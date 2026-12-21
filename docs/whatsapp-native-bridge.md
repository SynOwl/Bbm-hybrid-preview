# Native WhatsApp bridge for the Android WebView host

The GitHub Pages application is a React/Vite web app; this repository does not contain the Android/iOS React Native shell. The web app therefore sends a native navigation request through the standard `window.ReactNativeWebView.postMessage` bridge when that bridge is injected by the host. The host must handle the message below with React Native `Linking.openURL`.

Message:
```json
{
  "type": "BBM_OPEN_EXTERNAL_URL",
  "url": "whatsapp://send?phone=6285778843327&text=...",
  "fallbackUrl": "https://wa.me/6285778843327?text=..."
}
```

React Native WebView host example:
```tsx
import { Linking } from 'react-native';
import WebView, { WebViewMessageEvent } from 'react-native-webview';

async function onMessage(event: WebViewMessageEvent) {
  let message: any;
  try { message = JSON.parse(event.nativeEvent.data); } catch { return; }
  if (message?.type !== 'BBM_OPEN_EXTERNAL_URL' || typeof message.url !== 'string') return;

  try {
    await Linking.openURL(message.url);
  } catch {
    if (typeof message.fallbackUrl === 'string') {
      try { await Linking.openURL(message.fallbackUrl); } catch {}
    }
  }
}

<WebView onMessage={onMessage} />
```

The web app commits the completed session locally on the user's explicit **Kirim ke WA Mami** click before sending this message. WhatsApp launch failure therefore cannot roll back or prevent the session commit. The report remains available in the bank result screen for its Salin and .txt actions.

If the native shell does not inject `ReactNativeWebView`, the web app attempts a top-level `whatsapp://` navigation as a browser/WebView fallback. Native `Linking.openURL` behavior requires the host-side handler above; that native shell is not part of this repository.
