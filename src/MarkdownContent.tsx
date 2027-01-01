import ReactMarkdown from "react-markdown";
import { invoke } from "@tauri-apps/api/core";
import remarkBreaks from "remark-breaks";
import remarkGfm from "remark-gfm";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { formatCodexDirectives } from "@codex-board/protocol";
export { formatCodexDirectives } from "@codex-board/protocol";

export async function copyChatText(value: string) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(value);
    return;
  }
  const field = document.createElement("textarea");
  field.value = value;
  field.readOnly = true;
  field.style.cssText = "position:fixed;opacity:0";
  document.body.appendChild(field);
  try {
    field.select();
    if (!document.execCommand("copy")) throw new Error("Could not copy to clipboard.");
  } finally {
    field.remove();
  }
}

function CopyableCodeBlock({ children }: { children: ReactNode }) {
  const content = useRef<HTMLPreElement>(null);
  const [feedback, setFeedback] = useState("");
  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(""), 1800);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  async function copy() {
    const text = content.current?.textContent;
    if (!text) return;
    try {
      await copyChatText(text);
      setFeedback("Copied");
    } catch {
      setFeedback("Copy failed");
    }
  }

  return <div className="markdown-code-block">
    <div className="markdown-code-actions">
      <button type="button" onClick={() => void copy()} aria-label="Copy block">{feedback || "Copy"}</button>
      <span className="markdown-copy-status" role="status">{feedback}</span>
    </div>
    <pre ref={content}>{children}</pre>
  </div>;
}

function fileUrlPath(href: string): string | null {
  try {
    const url = new URL(href);
    if (url.protocol !== "file:") return null;
    const pathname = decodeURIComponent(url.pathname);
    return url.hostname && url.hostname !== "localhost"
      ? `\\\\${url.hostname}${pathname.replaceAll("/", "\\")}`
      : /^\/[A-Za-z]:\//.test(pathname) ? pathname.slice(1).replaceAll("/", "\\") : pathname;
  } catch { return null; }
}

function MarkdownImage({ src, alt }: { src?: string; alt?: string }) {
  const path = src?.startsWith("file://") ? fileUrlPath(src) : src && (/^(?:\/|[A-Za-z]:\\|\\\\)/.test(src) ? src : null);
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!path) return;
    let active = true;
    void invoke<string>("read_chat_image", { path }).then(value => { if (active) setDataUrl(value); }).catch(() => { if (active) setDataUrl(null); });
    return () => { active = false; };
  }, [path]);
  if (!path) return src ? <img src={src} alt={alt || ""} /> : null;
  return dataUrl ? <img className="chat-markdown-image" src={dataUrl} alt={alt || "Image from Codex"} /> : <span className="chat-generated-image-placeholder">Image unavailable</span>;
}

function localPathToFileUrl(path: string) {
  const normalized = path.trim().replaceAll("\\", "/");
  return normalized.startsWith("/") ? `file://${encodeURI(normalized)}` : `file:///${encodeURI(normalized)}`;
}

function normalizeLocalAddress(href: string): string {
  return /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{2,5})?(?:[/?#]|$)/i.test(href) ? `http://${href}` : href;
}

function linkifyLocalPaths(source: string) {
  let fenced = false;
  return source.split("\n").map((line) => {
    if (line.trimStart().startsWith("```")) {
      fenced = !fenced;
      return line;
    }
    if (fenced || line.includes("](") || line.includes("<http")) return line;
    const windowsPaths = line.replace(/(^|[\s(:])([A-Za-z]:\\[^<>\"|?*\r\n]+|\\\\[^<>\"|?*\r\n]+)/g, (match, prefix, rawPath) => {
      const path = rawPath.replace(/[.,;:)]+$/, "");
      if (!path || path.includes("\\n")) return match;
      return `${prefix}[${path}](${localPathToFileUrl(path)})`;
    });
    const quotedLocalAddresses = windowsPaths.replace(/`((?:https?:\/\/)?(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{2,5})?(?:\/[^`\r\n]*)?)`/gi, (_match, address) => {
      return `[${address}](${normalizeLocalAddress(address)})`;
    });
    const quotedUnixPaths = quotedLocalAddresses.replace(/`((?:\/mnt\/[A-Za-z](?:\/|$)|\/(?:home|tmp|workspace|workspaces|root|opt|var)\/)[^`\r\n]+)`/g, (_match, rawPath) => {
      const path = rawPath.replace(/[.,;:)]+$/, "");
      return `[${path}](${localPathToFileUrl(path)})`;
    });
    const linkedPaths = quotedUnixPaths.replace(/(^|[\s(:])((?:\/mnt\/[A-Za-z](?:\/|$)|\/(?:home|tmp|workspace|workspaces|root|opt|var)\/)[^<>\"|?*\s]+)/g, (match, prefix, rawPath) => {
      const path = rawPath.replace(/[.,;:)]+$/, "");
      return path ? `${prefix}[${path}](${localPathToFileUrl(path)})` : match;
    });
    return linkedPaths.replace(/(^|[\s(])((?:localhost|127\.0\.0\.1|\[::1\]):\d{2,5}(?:\/[^\s<>)\]]*)?)/gi, (_match, prefix, rawAddress) => {
      const address = rawAddress.replace(/[.,;:]+$/, "");
      return `${prefix}[${address}](http://${address})`;
    });
  }).join("\n");
}

export function MarkdownContent({ children }: { children: string }) {
  const [linkError, setLinkError] = useState<string | null>(null);
  const [externalLink, setExternalLink] = useState<{ url: string; message: string } | null>(null);
  const openLink = (href: string | undefined) => {
    if (!href) return;
    setLinkError(null);
    setExternalLink(null);
    if (href.startsWith("/") || /^[A-Za-z]:\\/.test(href) || href.startsWith("\\\\")) {
      void invoke("open_local_path", { path: href }).catch((error: unknown) => {
        setLinkError(error instanceof Error ? error.message : String(error));
      });
      return;
    }
    if (href.startsWith("file://")) {
      const localPath = fileUrlPath(href);
      if (!localPath) return;
      void invoke("open_local_path", { path: localPath }).catch((error: unknown) => {
        setLinkError(error instanceof Error ? error.message : String(error));
      });
      return;
    }
    if (!/^https?:\/\//i.test(href)) return;
    setExternalLink({ url: href, message: "Opening link in your browser…" });
    void invoke("open_external_url", { url: href }).then(() => {
      setExternalLink({ url: href, message: "Link sent to Windows. If the browser did not open, copy the link." });
    }).catch((error: unknown) => {
      setExternalLink({ url: href, message: "The browser could not be opened. Copy the link instead." });
      setLinkError(error instanceof Error ? error.message : String(error));
    });
  };

  return (
    <div className="markdown-content">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkBreaks]}
        urlTransform={(url) => url}
        components={{
          a: ({ href, children: label }) => (
            <a
              href={href ? normalizeLocalAddress(href) : href}
              title={href}
              target="_blank"
              rel="noreferrer"
              onClick={(event) => {
                event.preventDefault();
                openLink(href ? normalizeLocalAddress(href) : href);
              }}
            >
              {label}
            </a>
          ),
          img: ({ src, alt }) => <MarkdownImage src={src} alt={alt} />,
          pre: ({ children }) => <CopyableCodeBlock>{children}</CopyableCodeBlock>,
        }}
      >
        {linkifyLocalPaths(formatCodexDirectives(children))}
      </ReactMarkdown>
      {externalLink && <div className="external-link-feedback" role="status">
        <span>{externalLink.message}</span>
        <button type="button" onClick={() => void copyChatText(externalLink.url).then(() => {
          setExternalLink({ ...externalLink, message: "Link copied." });
        }).catch((error: unknown) => {
          setLinkError(error instanceof Error ? error.message : String(error));
        })}>Copy link</button>
      </div>}
      {linkError && <div className="local-path-error" role="alert">Could not open this link from Windows: {linkError}</div>}
    </div>
  );
}
