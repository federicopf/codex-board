import { Alert, Linking } from "react-native";
import MarkdownIt from "markdown-it";

export const chatMarkdownParser = new MarkdownIt({ typographer: true, linkify: true });

export function openMobileChatLink(rawUrl: string): boolean {
  const url = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:[/?#]|$)/i.test(rawUrl)
    ? `http://${rawUrl}` : rawUrl;
  if (!/^(?:https?:\/\/|mailto:|tel:)/i.test(url)) {
    Alert.alert("Link unavailable", /^file:|^(?:\/|[A-Za-z]:\\|\\\\)/i.test(url)
      ? "This link points to a file on the PC. Open it from Codex Board on Windows."
      : "This link format cannot be opened on the phone.");
    return false;
  }
  void Linking.openURL(url).catch((error: unknown) => {
    Alert.alert("Could not open link", error instanceof Error ? error.message : String(error));
  });
  return false;
}
