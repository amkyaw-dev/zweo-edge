/**
 * Zero MT — Email code sender (Google Apps Script Web App)
 * =========================================================
 *
 * ဒီ Apps Script က Zero MT backend (Cloudflare Worker / Python FastAPI) ကနေ ပို့လိုက်တဲ့
 * ၆ လုံး ကုဒ် (login / register / password reset) ကို လက်ခံပြီး သုံးစွဲသူရဲ့ Email ဆီ
 * MailApp နဲ့ ပို့ပေးပါတယ်။
 *
 * Deploy လုပ်နည်း
 * ---------------
 * 1. script.google.com မှာ အသစ် project တစ်ခု ဖွင့်ပြီး ဒီ code အကုန် paste လုပ်ပါ။
 * 2. Deploy ▸ New deployment ▸ Web app ကို ရွေးပါ။
 *      - Execute as :  Me
 *      - Who has access :  Anyone   ← ⚠️ အရေးကြီး (ဒီအတိုင်းမဖြစ်ရင် backend က 401 ရပါမယ်)
 * 3. "Deploy" နှိပ်ပြီး ထွက်လာတဲ့ Web app URL (https://script.google.com/macros/s/.../exec)
 *    ကို Cloudflare secret `GAS_MAIL_URL` အနေနဲ့ ထည့်ပါ။
 *
 * Backend က ပို့ပေးတဲ့ JSON (Content-Type: application/json)
 * -----------------------------------------------------------
 *   {
 *     "email": "user@gmail.com",        // field အမည် တစ်ခုကို အနည်းဆုံး include ပါ
 *     "to": "user@gmail.com",
 *     "gmail": "user@gmail.com",
 *     "recipient": "user@gmail.com",
 *     "code": "074624",
 *     "subject": "Zero MT — စကားဝှက် ပြန်သတ်ရန် ကုဒ်",
 *     "body": "Zero MT — ... \nကုဒ်: 074624 ...",
 *     "message": "...",
 *     "app": "Zero MT"
 *   }
 *
 * (form-urlencoded `email=...&code=...` နဲ့ ပို့လာရင်လည်း ဖတ်လို့ရအောင် လုပ်ထားပါတယ်)
 */

function doPost(e) {
  try {
    var data = parsePayload(e);
    var to = firstNonEmpty(data.email, data.to, data.gmail, data.recipient);
    var code = String(data.code || '').trim();

    if (!to) return json({ ok: false, error: 'recipient email missing' });
    if (!isEmail(to)) return json({ ok: false, error: 'invalid email: ' + to });
    if (!code) return json({ ok: false, error: 'code missing' });

    var subject = data.subject || ('Zero MT — ကုဒ်: ' + code);
    var body = data.body || data.message || ('Zero MT ကုဒ်: ' + code);
    MailApp.sendEmail({ to: to, subject: subject, body: body, name: 'Zero MT' });
    Logger.log('sent code to ' + to);
    return json({ ok: true, to: to });
  } catch (err) {
    Logger.log('error: ' + err);
    return json({ ok: false, error: String(err) });
  }
}

/** Health / စစ်ဆေးမှုအတွက် — browser မှာ GET ခေါ်ကြည့်ရုံနဲ့ ရနိုင်ပါတယ် */
function doGet() {
  return json({
    ok: true,
    service: 'Zero MT email code sender',
    note: 'POST here with JSON { email|to|gmail|recipient, code, subject, body|message }',
  });
}

/**
 * JSON body ရော form fields ရော ဖတ်လို့ရအောင် — backend က application/json နဲ့ ပို့ပါတယ်။
 */
function parsePayload(e) {
  var postData = e && e.postData && e.postData.contents;
  if (postData) {
    try {
      var parsed = JSON.parse(postData);
      if (parsed && typeof parsed === 'object') return parsed;
    } catch (err) {
      // JSON မဟုတ်ရင် form-urlencoded ဖြစ်နိုင်တယ် -> အောက်မှာ ဆက်ကိုင်တယ်
    }
    if (postData.indexOf('=') !== -1) {
      return paramsToObject(postData);
    }
  }
  return (e && e.parameter) ? e.parameter : {};
}

/** "a=1&b=2" ပုံစံ payload ကို object အဖြစ် ပြောင်းပေးတယ် */
function paramsToObject(str) {
  var out = {};
  str.split('&').forEach(function (pair) {
    var kv = pair.split('=');
    if (kv[0]) {
      out[decodeURIComponent(kv[0])] = decodeURIComponent((kv[1] || '').replace(/\+/g, ' '));
    }
  });
  return out;
}

function isEmail(v) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
}

function firstNonEmpty() {
  for (var i = 0; i < arguments.length; i++) {
    var v = String(arguments[i] || '').trim();
    if (v) return v;
  }
  return '';
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}