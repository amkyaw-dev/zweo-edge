import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'api.dart';

class AppState extends ChangeNotifier {
  AppState._();
  static final AppState instance = AppState._();

  static const _tokenKey = 'zeromt_token';
  static const _langKey = 'zeromt_lang';

  SharedPreferences? _prefs;
  String? token;
  Map<String, dynamic>? user;
  bool admin = false;
  String lang = 'my';

  bool get authed => token != null && token!.isNotEmpty;

  Future<void> init(SharedPreferences prefs) async {
    _prefs = prefs;
    token = prefs.getString(_tokenKey);
    Api.token = token;
    lang = prefs.getString(_langKey) ?? 'my';
    if (authed) {
      try {
        await refreshMe();
      } catch (_) {}
    }
  }

  Future<void> refreshMe() async {
    try {
      final me = await Api.getJson('/api/me');
      final ok = me['ok'] == true;
      user = ok && me['user'] is Map ? (me['user'] as Map).cast<String, dynamic>() : null;
      admin = ok && me['admin'] == true;
      notifyListeners();
    } catch (_) {}
  }

  Future<void> setToken(String? t) async {
    token = (t == null || t.isEmpty) ? null : t;
    Api.token = token;
    await _prefs?.setString(_tokenKey, token ?? '');
    if (token == null) {
      user = null;
      admin = false;
    }
    notifyListeners();
  }

  Future<void> afterLogin(String? t) async {
    await setToken(t);
    await refreshMe();
  }

  Future<void> logout() async {
    try {
      await Api.post('/api/logout');
    } catch (_) {}
    await setToken(null);
  }

  void setLang(String l) {
    lang = l;
    _prefs?.setString(_langKey, l);
    notifyListeners();
  }
}
