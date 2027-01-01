mod automations;
mod automation_result;
mod codex;
mod notifications;
mod persistence;
mod remote;
mod local_paths;
mod project_setup;

use automations::{Automation, AutomationEnabledInput, AutomationStore, CreateAutomationInput};
use codex::{
    CodexClient, CodexErrorDto, CodexEventDto, QueuedMessage, SendOutcome, ThreadDto,
    TurnCoordinator, TurnSettings,
};
use notifications::{BoardNotification, NotificationStore};
use remote::{BoardConfig, GatewayInfo, ProjectNameInput, RemoteGateway, TailscaleInfo, TurnPreferencesPatch};
use project_setup::CreateProjectInput;
use serde_json::Value;
use std::sync::Arc;
use tauri::Manager;

#[tauri::command]
fn open_external_url(url: String) -> Result<(), String> {
    let url = url.trim();
    let lower = url.to_ascii_lowercase();
    if !lower.starts_with("https://") && !lower.starts_with("http://") && !lower.starts_with("file:///") {
        return Err("Only http(s) and local file links can be opened".into());
    }
    if lower.starts_with("file:///") {
        opener::open(url).map_err(|error| error.to_string())
    } else {
        #[cfg(target_os = "windows")]
        {
            // Launch through Explorer so the URL reaches the user's default browser
            // even when ShellExecute from the app process reports success without opening it.
            if let Some(system_root) = std::env::var_os("SystemRoot") {
                let explorer = std::path::PathBuf::from(system_root).join("explorer.exe");
                if std::process::Command::new(explorer).arg(url).spawn().is_ok() {
                    return Ok(());
                }
            }
            opener::open_browser(url).map_err(|error| error.to_string())
        }
        #[cfg(not(target_os = "windows"))]
        {
            opener::open_browser(url).map_err(|error| error.to_string())
        }
    }
}

#[tauri::command]
fn open_local_path(path: String) -> Result<(), String> {
    let path = local_paths::resolve_local_path(&path)?;
    if !path.is_absolute() {
        return Err("Only absolute local paths can be opened".into());
    }
    opener::open(&path).or_else(|open_error| {
        opener::reveal(&path).map_err(|reveal_error| {
            format!("Could not open the file ({open_error}) or show it in the file manager ({reveal_error})")
        })
    })
}

#[tauri::command]
fn read_chat_image(path: String) -> Result<String, String> {
    let path = local_paths::resolve_local_path(&path)?;
    if !path.is_absolute() { return Err("Image path must be absolute".into()); }
    let extension = path.extension().and_then(|value| value.to_str()).unwrap_or("").to_ascii_lowercase();
    let mime = match extension.as_str() { "png" => "image/png", "jpg" | "jpeg" => "image/jpeg", "webp" => "image/webp", "gif" => "image/gif", _ => return Err("Unsupported image type".into()) };
    let metadata = std::fs::metadata(&path).map_err(|error| error.to_string())?;
    if !metadata.is_file() || metadata.len() > 24 * 1024 * 1024 { return Err("Image is too large or unavailable".into()); }
    use base64::Engine;
    let bytes = std::fs::read(path).map_err(|error| error.to_string())?;
    Ok(format!("data:{mime};base64,{}", base64::engine::general_purpose::STANDARD.encode(bytes)))
}

#[tauri::command]
async fn list_threads(
    client: tauri::State<'_, Arc<CodexClient>>,
) -> Result<Vec<ThreadDto>, CodexErrorDto> {
    client.list_threads().await
}

#[tauri::command]
async fn get_rate_limits(
    client: tauri::State<'_, Arc<CodexClient>>,
) -> Result<Value, CodexErrorDto> {
    client.rate_limits().await
}

#[tauri::command]
async fn rename_thread(
    client: tauri::State<'_, Arc<CodexClient>>,
    thread_id: String,
    new_name: String,
) -> Result<ThreadDto, CodexErrorDto> {
    client.rename_thread(thread_id, new_name).await
}

#[tauri::command]
async fn archive_thread(
    client: tauri::State<'_, Arc<CodexClient>>,
    thread_id: String,
) -> Result<(), CodexErrorDto> {
    client.archive_thread(thread_id).await
}

#[tauri::command]
async fn create_thread(
    client: tauri::State<'_, Arc<CodexClient>>,
    gateway: tauri::State<'_, RemoteGateway>,
    cwd: String,
    category: String,
    title: String,
    prompt: String,
    image_urls: Option<Vec<String>>,
    model: Option<String>,
) -> Result<ThreadDto, CodexErrorDto> {
    let cwd = if cwd.trim().is_empty() { gateway.general_chat_cwd() } else { cwd };
    let name = if category.trim().is_empty() || category == "Uncategorized" {
        title.trim().to_owned()
    } else {
        format!("{} - {}", category.trim(), title.trim())
    };
    let thread = client.create_thread(cwd, name, prompt, image_urls.unwrap_or_default(), model.clone()).await?;
    if let Some(model) = model.filter(|value| !value.trim().is_empty()) {
        let saved = gateway.set_thread_turn_settings(&thread.id, TurnPreferencesPatch { model: Some(model), ..Default::default() })
            .map_err(|error| CodexErrorDto::new(codex::CodexErrorCode::RequestFailed, "Conversation created, but its model preference could not be saved").with_details(error))?;
        client.emit_local_event("board/config/updated", serde_json::to_value(&saved)
            .map_err(|error| CodexErrorDto::new(codex::CodexErrorCode::ProtocolError, "Could not announce conversation model").with_details(error.to_string()))?).await;
    }
    Ok(thread)
}

#[tauri::command]
async fn fork_thread(
    client: tauri::State<'_, Arc<CodexClient>>,
    thread_id: String,
    category: String,
    title: String,
    last_turn_id: Option<String>,
) -> Result<ThreadDto, CodexErrorDto> {
    let name = if category.trim().is_empty() || category == "Uncategorized" {
        title.trim().to_owned()
    } else {
        format!("{} - {}", category.trim(), title.trim())
    };
    client.fork_thread(thread_id, name, last_turn_id).await
}

#[tauri::command]
async fn load_thread(
    client: tauri::State<'_, Arc<CodexClient>>,
    thread_id: String,
) -> Result<Value, CodexErrorDto> {
    client.load_thread(thread_id).await
}

#[tauri::command]
async fn get_models(
    client: tauri::State<'_, Arc<CodexClient>>,
) -> Result<Value, CodexErrorDto> {
    client.list_models().await
}

#[tauri::command]
async fn send_message(
    coordinator: tauri::State<'_, Arc<TurnCoordinator>>,
    thread_id: String,
    text: String,
    image_url: Option<String>,
    image_urls: Option<Vec<String>>,
    settings: Option<TurnSettings>,
) -> Result<SendOutcome, CodexErrorDto> {
    let mut urls = image_urls.unwrap_or_default();
    if let Some(url) = image_url {
        if !urls.contains(&url) { urls.push(url); }
    }
    coordinator.send_with_images(thread_id, text, urls, settings).await
}

#[tauri::command]
async fn message_queues(
    coordinator: tauri::State<'_, Arc<TurnCoordinator>>,
) -> Result<std::collections::HashMap<String, Vec<QueuedMessage>>, String> {
    Ok(coordinator.queues().await)
}

#[tauri::command]
async fn remove_queued_message(
    coordinator: tauri::State<'_, Arc<TurnCoordinator>>,
    thread_id: String,
    message_id: String,
) -> Result<bool, String> {
    Ok(coordinator.remove(&thread_id, &message_id).await)
}

#[tauri::command]
async fn interrupt_turn(
    client: tauri::State<'_, Arc<CodexClient>>,
    thread_id: String,
    turn_id: String,
) -> Result<(), CodexErrorDto> {
    client.interrupt_turn(thread_id, turn_id).await
}

#[tauri::command]
async fn compact_thread(
    client: tauri::State<'_, Arc<CodexClient>>,
    thread_id: String,
) -> Result<Value, CodexErrorDto> {
    client.compact_thread(thread_id).await
}

#[tauri::command]
async fn drain_codex_events(
    client: tauri::State<'_, Arc<CodexClient>>,
) -> Result<Vec<CodexEventDto>, CodexErrorDto> {
    Ok(client.drain_events().await)
}

#[tauri::command]
async fn respond_to_codex_request(
    client: tauri::State<'_, Arc<CodexClient>>,
    request_id: Value,
    result: Value,
) -> Result<(), CodexErrorDto> {
    client.respond_to_request(request_id, result).await
}

#[tauri::command]
fn gateway_info(gateway: tauri::State<'_, RemoteGateway>) -> GatewayInfo {
    gateway.info()
}

#[tauri::command]
fn get_board_config(gateway: tauri::State<'_, RemoteGateway>) -> BoardConfig {
    gateway.board_config()
}

#[tauri::command]
async fn set_board_config(
    gateway: tauri::State<'_, RemoteGateway>,
    client: tauri::State<'_, Arc<CodexClient>>,
    config: BoardConfig,
) -> Result<BoardConfig, String> {
    let saved = gateway.set_board_config(config)?;
    client
        .emit_local_event(
            "board/config/updated",
            serde_json::to_value(&saved).map_err(|error| error.to_string())?,
        )
        .await;
    Ok(saved)
}

#[tauri::command]
async fn create_project(
    gateway: tauri::State<'_, RemoteGateway>,
    client: tauri::State<'_, Arc<CodexClient>>,
    input: CreateProjectInput,
) -> Result<remote::CreatedProject, String> {
    let cwd = tauri::async_runtime::spawn_blocking(move || project_setup::create_project_directory(&input))
        .await.map_err(|error| error.to_string())??;
    let created = gateway.register_project(cwd)?;
    client.emit_local_event("board/config/updated", serde_json::to_value(&created.config).map_err(|error| error.to_string())?).await;
    Ok(created)
}

#[tauri::command]
async fn delete_customer(
    gateway: tauri::State<'_, RemoteGateway>,
    client: tauri::State<'_, Arc<CodexClient>>,
    customer_id: String,
) -> Result<BoardConfig, String> {
    let saved = gateway.delete_customer(&customer_id)?;
    client.emit_local_event(
        "board/config/updated",
        serde_json::to_value(&saved).map_err(|error| error.to_string())?,
    ).await;
    Ok(saved)
}

#[tauri::command]
async fn set_thread_favorite(
    gateway: tauri::State<'_, RemoteGateway>,
    client: tauri::State<'_, Arc<CodexClient>>,
    thread_id: String,
    favorite: bool,
) -> Result<BoardConfig, String> {
    let saved = gateway.set_thread_favorite(&thread_id, favorite)?;
    client.emit_local_event(
        "board/config/updated",
        serde_json::to_value(&saved).map_err(|error| error.to_string())?,
    ).await;
    Ok(saved)
}

#[tauri::command]
async fn rename_project(
    gateway: tauri::State<'_, RemoteGateway>,
    client: tauri::State<'_, Arc<CodexClient>>,
    input: ProjectNameInput,
) -> Result<BoardConfig, String> {
    let saved = gateway.rename_project(input)?;
    client.emit_local_event(
        "board/config/updated",
        serde_json::to_value(&saved).map_err(|error| error.to_string())?,
    ).await;
    Ok(saved)
}

#[tauri::command]
async fn delete_project(
    gateway: tauri::State<'_, RemoteGateway>,
    client: tauri::State<'_, Arc<CodexClient>>,
    cwd: String,
) -> Result<BoardConfig, String> {
    let saved = gateway.delete_project(&cwd)?;
    client.emit_local_event(
        "board/config/updated",
        serde_json::to_value(&saved).map_err(|error| error.to_string())?,
    ).await;
    Ok(saved)
}

#[tauri::command]
async fn set_project_archived(
    gateway: tauri::State<'_, RemoteGateway>,
    client: tauri::State<'_, Arc<CodexClient>>,
    cwd: String,
    archived: bool,
) -> Result<BoardConfig, String> {
    let saved = gateway.set_project_archived(&cwd, archived)?;
    client.emit_local_event(
        "board/config/updated",
        serde_json::to_value(&saved).map_err(|error| error.to_string())?,
    ).await;
    Ok(saved)
}

#[tauri::command]
async fn set_turn_settings(
    gateway: tauri::State<'_, RemoteGateway>,
    client: tauri::State<'_, Arc<CodexClient>>,
    settings: TurnPreferencesPatch,
) -> Result<BoardConfig, String> {
    let saved = gateway.set_turn_settings(settings)?;
    client.emit_local_event(
        "board/config/updated",
        serde_json::to_value(&saved).map_err(|error| error.to_string())?,
    ).await;
    Ok(saved)
}

#[tauri::command]
async fn set_thread_turn_settings(
    gateway: tauri::State<'_, RemoteGateway>,
    client: tauri::State<'_, Arc<CodexClient>>,
    thread_id: String,
    settings: TurnPreferencesPatch,
) -> Result<BoardConfig, String> {
    let saved = gateway.set_thread_turn_settings(&thread_id, settings)?;
    client.emit_local_event(
        "board/config/updated",
        serde_json::to_value(&saved).map_err(|error| error.to_string())?,
    ).await;
    Ok(saved)
}

#[tauri::command]
async fn tailscale_status() -> TailscaleInfo {
    remote::tailscale_status().await
}

#[tauri::command]
async fn configure_tailscale_serve() -> Result<TailscaleInfo, String> {
    remote::configure_tailscale_serve().await
}

#[tauri::command]
async fn list_automations(
    store: tauri::State<'_, Arc<AutomationStore>>,
) -> Result<Vec<Automation>, String> {
    Ok(store.list().await)
}

#[tauri::command]
async fn create_automation(
    store: tauri::State<'_, Arc<AutomationStore>>,
    input: CreateAutomationInput,
) -> Result<Automation, String> {
    store.create(input).await
}

#[tauri::command]
async fn retry_automation(store: tauri::State<'_, Arc<AutomationStore>>, id: String) -> Result<(), String> {
    store.retry(&id).await
}

#[tauri::command]
async fn run_automation_now(store: tauri::State<'_, Arc<AutomationStore>>, id: String) -> Result<(), String> {
    store.run_now(&id).await
}

#[tauri::command]
async fn update_automation(
    store: tauri::State<'_, Arc<AutomationStore>>,
    id: String,
    input: CreateAutomationInput,
) -> Result<Automation, String> {
    store.update(&id, input).await
}

#[tauri::command]
async fn set_automation_enabled(
    store: tauri::State<'_, Arc<AutomationStore>>,
    id: String,
    input: AutomationEnabledInput,
) -> Result<Automation, String> {
    store.set_enabled(&id, input.enabled).await
}

#[tauri::command]
async fn delete_automation(
    store: tauri::State<'_, Arc<AutomationStore>>,
    id: String,
) -> Result<bool, String> {
    store.delete(&id).await
}

#[tauri::command]
async fn list_notifications(
    store: tauri::State<'_, Arc<NotificationStore>>,
) -> Result<Vec<BoardNotification>, String> {
    Ok(store.list().await)
}
#[tauri::command]
async fn mark_notifications_read(
    store: tauri::State<'_, Arc<NotificationStore>>,
    id: Option<String>,
    thread_id: Option<String>,
) -> Result<(), String> {
    store.mark_read(id.as_deref(), thread_id.as_deref()).await
}
#[tauri::command]
async fn clear_notifications(
    store: tauri::State<'_, Arc<NotificationStore>>,
) -> Result<(), String> {
    store.clear().await
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .setup(move |app| {
            let directory = app.path().app_data_dir()?;
            std::fs::create_dir_all(&directory)?;
            let client = Arc::new(CodexClient::with_attachment_dir(directory.join("attachments")));
            app.manage(client.clone());
            let coordinator =
                TurnCoordinator::new(client.clone(), directory.join("message-queues.json"));
            coordinator.start();
            let automations = AutomationStore::new(
                directory.join("automations.json"),
                client.clone(),
                coordinator.clone(),
            );
            let notifications =
                NotificationStore::new(directory.join("notifications.json"), client.clone());
            automations.start();
            let gateway = RemoteGateway::prepare(&directory).map_err(|error| {
                std::io::Error::other(format!("Could not prepare remote gateway: {error}"))
            })?;
            gateway.start(
                client.clone(),
                coordinator.clone(),
                automations.clone(),
                notifications.clone(),
            );
            app.manage(coordinator);
            app.manage(automations);
            app.manage(notifications);
            app.manage(gateway);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            list_threads,
            get_rate_limits,
            rename_thread,
            create_thread,
            archive_thread,
            fork_thread,
            load_thread,
            get_models,
            send_message,
            message_queues,
            remove_queued_message,
            interrupt_turn,
            compact_thread,
            drain_codex_events,
            respond_to_codex_request,
            gateway_info,
            get_board_config,
            set_board_config,
            create_project,
            set_thread_favorite,
            delete_customer,
            rename_project,
            delete_project,
            set_project_archived,
            set_turn_settings,
            set_thread_turn_settings,
            tailscale_status,
            configure_tailscale_serve,
            list_automations,
            create_automation,
            update_automation,
            retry_automation,
            run_automation_now,
            set_automation_enabled,
            delete_automation,
            list_notifications,
            mark_notifications_read,
            clear_notifications,
            open_external_url
            ,open_local_path
            ,read_chat_image
        ])
        .build(tauri::generate_context!())
        .expect("error while building Codex Board");

    app.run(|app_handle, event| {
        if matches!(
            event,
            tauri::RunEvent::Exit | tauri::RunEvent::ExitRequested { .. }
        ) {
            app_handle
                .state::<Arc<CodexClient>>()
                .shutdown_best_effort();
        }
    });
}
