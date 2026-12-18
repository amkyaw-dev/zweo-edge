import 'dart:convert';
import 'dart:html' as apijsWindow;
import 'dart:typed_data';
import 'package:http/http.dart' as http;

class ApiException implements Exception {
  final String message;
  ApiException(this.message);
  @override
  String toString() => message;
}

class Api {
  Api._();

  static const String _define = String.fromEnvironment('ZEROMT_API', defaultValue: '');
  static const String defaultBase = 'http://127.0.0.1:12000';

  /// Optional runtime override injected as `window.ZEROMT_API` by config.js.
  static String? _windowBase() {
    try {
      // ignore: avoid_dynamic_calls
      final v = (apijsWindow.window as dynamic)['ZEROMT_API'];
      return v != null ? v.toString() : null;
    } catch (_) {
      return null;
    }
  }

  static String get base {
    final w = _windowBase();
    if (w != null && w.isNotEmpty) return w;
    if (_define.isNotEmpty) return _define;
    return defaultBase;
  }

  static String? token;

  static Map<String, String> get _headers => {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        if (token != null && token!.isNotEmpty) 'Authorization': 'Bearer $token',
      };

  static Uri _uri(String path) => Uri.parse('$base$path');

  static Map<String, dynamic> _decode(http.Response r) {
    if (r.bodyBytes.isEmpty) return {};
    return jsonDecode(utf8.decode(r.bodyBytes)) as Map<String, dynamic>;
  }

  static Future<Map<String, dynamic>> post(
      String path, [Map<String, dynamic>? body]) async {
    final res = await http.post(_uri(path),
        headers: _headers, body: jsonEncode(body ?? {}));
    final data = _decode(res);
    if (res.statusCode >= 200 && res.statusCode < 300) return data;
    throw ApiException(data['detail']?.toString() ?? 'HTTP ${res.statusCode}');
  }

  static Future<Map<String, dynamic>> getJson(String path) async {
    final res = await http.get(_uri(path), headers: _headers);
    final data = _decode(res);
    if (res.statusCode >= 200 && res.statusCode < 300) return data;
    throw ApiException(data['detail']?.toString() ?? 'HTTP ${res.statusCode}');
  }

  /// POST returning an audio payload (MP3/WAV).
  static Future<Uint8List> postAudio(
      String path, Map<String, dynamic> body) async {
    final res = await http.post(_uri(path),
        headers: _headers, body: jsonEncode(body));
    if (res.statusCode >= 200 && res.statusCode < 300) return res.bodyBytes;
    final data = _decode(res);
    throw ApiException(data['detail']?.toString() ?? 'HTTP ${res.statusCode}');
  }

  /// Resolve a backend-relative URL like "/files/voices.txt".
  static String resolveUrl(String url) {
    if (url.isEmpty) return '';
    if (url.startsWith('http://') || url.startsWith('https://')) return url;
    if (url.startsWith('/')) return '$base$url';
    return url;
  }
}
