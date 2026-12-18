import 'dart:html' as html;
import 'dart:typed_data';

String blobUrl(Uint8List bytes, String mime) =>
    html.Url.createObjectUrl(html.Blob([bytes], mime));

void urlRevoke(String url) => html.Url.revokeObjectUrl(url);

void downloadBytes(Uint8List bytes, String name, String mime) {
  final url = blobUrl(bytes, mime);
  downloadUrl(url, name);
  urlRevoke(url);
}

void downloadUrl(String url, String name) {
  final a = html.AnchorElement(href: url)..download = name;
  a.click();
}

void openInNewTab(String url) => html.window.open(url, '_blank');
