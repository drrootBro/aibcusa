/**
 * AIBC AI Receptionist — embeddable website widget (vanilla JS + CSS, no deps)
 * ---------------------------------------------------------------------------
 * Embed on any static page:
 *   <script src="https://YOUR-WORKER-DOMAIN/widget.js"
 *           data-api="https://YOUR-WORKER-DOMAIN"></script>
 * Or set window.AIBC_AGENT_API = "https://YOUR-WORKER-DOMAIN" before loading.
 * Add ?mock=1 to the page URL (or data-mock="1") to force offline mock mode
 * for front-end testing without a deployed Worker.
 *
 * Voice in : Web Speech API (webkitSpeechRecognition, en-US) in Chrome;
 *            auto-degrades to typing when unavailable / mic denied.
 * Voice out: Worker /tts audio first; falls back to speechSynthesis.
 * Lead     : when the agent emits [[LEAD {...}]] the widget strips it,
 *            POSTs it to /lead, and shows the visitor a summary card.
 * Answer mode (AIBC_AGENT_CONFIG at the top of the logic section):
 *   mode "human_first" rings the owner first (ringSeconds), AI takes over
 *   on no-answer; "ai_direct" = AI answers immediately. Mid-call, when the
 *   agent emits [[TRANSFER]] the widget rings the owner again; a missed
 *   transfer falls back to AI lead capture. Demo pages can simulate the
 *   owner via window.AIBC_OWNER_ANSWER() / window.AIBC_OWNER_DECLINE().
 */
(function () {
  "use strict";

  /* ------------------------------------------------------------------ *
   * Mock brain — pure logic, mirrors the Worker's system prompt so the
   * front-end chain (voice/type -> reply -> TTS -> lead capture) can be
   * verified offline. Exported for node self-tests (see bottom).
   * ------------------------------------------------------------------ */
  /* Language of the visitor's current message: 'zh' | 'vi' | 'en'.
   * Mixed messages follow the framing language (Chinese question words ->
   * Chinese reply; an English question that merely mentions a Chinese word
   * stays English), so replies never switch languages by accident. */
  function detectLang(s) {
    s = String(s || "");
    var cjk = (s.match(/[\u4e00-\u9fff]/g) || []).length;
    if (!cjk) {
      if (/[ăâđêôơưàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]/i.test(s)) return "vi";
      return "en";
    }
    if (/(多少|吗|呢|请问|我想|你们|需要|怎么|什么|价格|费用|收费)/.test(s)) return "zh";
    if (/\b(how|what|do|does|is|are|can|price|cost|much)\b/i.test(s) && cjk <= 2) return "en";
    return "zh";
  }

  /* ------------------------------------------------------------------ *
   * Answer-mode config — the shop owner picks ONE mode per deployment.
   * Edit these defaults per client, or set window.AIBC_AGENT_CONFIG
   * before the widget loads (the demo page's owner settings panel does
   * exactly that, and edits are live because the same object is shared).
   *   mode: "human_first" — ring the owner first; if they don't pick up
   *         within ringSeconds, the AI takes over and says so.
   *         "ai_direct"   — the AI answers immediately (24/7 plan).
   *   humanName: how the owner is referred to ("the owner", "Diane", …).
   * ------------------------------------------------------------------ */
  var AIBC_AGENT_CONFIG = { mode: "ai_direct", ringSeconds: 20, humanName: "the owner" };
  if (typeof window !== "undefined" && window.AIBC_AGENT_CONFIG) {
    for (var ck in AIBC_AGENT_CONFIG) {
      if (window.AIBC_AGENT_CONFIG[ck] !== undefined) AIBC_AGENT_CONFIG[ck] = window.AIBC_AGENT_CONFIG[ck];
    }
    window.AIBC_AGENT_CONFIG = AIBC_AGENT_CONFIG; // share the live object
  }

  /* ------------------------------------------------------------------ *
   * Call-flow lines: owner ringing / AI takeover / mid-call transfer.
   * `lang` is the visitor's language ('zh' | 'vi' | 'en'); the owner is
   * never silently skipped — a missed ring always lands on a spoken AI
   * line, and a missed transfer always lands on lead capture.
   * ------------------------------------------------------------------ */
  function ownerLabel(lang, humanName) {
    if (lang === "zh") return humanName && humanName !== "the owner" ? humanName : "店主";
    return humanName || "the owner";
  }
  function ringLine(lang, humanName) {
    var o = ownerLabel(lang, humanName);
    if (lang === "zh") return "📞 正在为您接通" + o + "，请稍候…";
    if (lang === "vi") return "📞 Đang kết nối bạn với " + o + ", vui lòng chờ giây lát…";
    return "📞 Connecting you to " + o + " — one moment…";
  }
  function handoffLine(lang, humanName) {
    // AI takes over at the START of a call after the owner didn't pick up.
    var o = ownerLabel(lang, humanName);
    if (lang === "zh") return o + "暂时接不了，我先帮您。您好，我是 AIBC 的 AI 接待员——网站、视频、24/7 接待都可以问我，也可以留个电话让团队回电。您想了解什么？";
    if (lang === "vi") return o + " hiện không nghe máy được, tôi xin hỗ trợ bạn trước nhé. Tôi là lễ tân AI của AIBC — bạn cứ hỏi về website, video hoặc dịch vụ lễ tân 24/7, hoặc để lại số điện thoại để đội ngũ gọi lại. Bạn cần giúp gì ạ?";
    return "Sorry — " + o + " can't come to the phone right now, so I'll help you in the meantime. I'm AIBC's AI receptionist: ask me about websites, videos, or our 24/7 receptionist service — or leave your number for a callback. How can I help?";
  }
  function ownerHelloLine(lang, humanName) {
    var o = ownerLabel(lang, humanName);
    if (lang === "zh") return "您好，我是" + o + "，电话接通了。（演示模式：真人接听为模拟）请问有什么可以帮您？";
    if (lang === "vi") return "Xin chào, tôi là " + o + " — đã kết nối rồi ạ. (Chế độ demo: phía người thật được mô phỏng.) Tôi có thể giúp gì cho bạn?";
    return "Hi, this is " + o + " — you're through! (Demo mode: the human side is simulated.) How can I help?";
  }
  function transferAskLine(lang, humanName) {
    var o = ownerLabel(lang, humanName);
    if (lang === "zh") return "好的，我这就为您接通" + o + "，请稍候…";
    if (lang === "vi") return "Được ạ, tôi đang chuyển máy cho " + o + ", vui lòng chờ giây lát…";
    return "Of course — let me connect you to " + o + " now, one moment…";
  }
  function transferFailLine(lang, humanName) {
    var o = ownerLabel(lang, humanName);
    if (lang === "zh") return o + "暂时没接通——别担心，您把姓名和电话留给我，" + o + "会尽快回电给您。";
    if (lang === "vi") return o + " hiện không nghe máy được — đừng lo, bạn để lại tên và số điện thoại, " + o + " sẽ gọi lại ngay khi có thể.";
    return o + " couldn't pick up just now — no worries, leave me your name and phone number and they'll call you right back.";
  }
  /* Explicit "get me a human" intent. Identity questions ("are you a real
   * person?", "你是不是真人") are NOT transfer requests — those get the
   * honesty answer instead. */
  function isTransferRequest(text) {
    var t = String(text || "");
    if (/(are you|is this|you a)\b[^.?!]*(real|human|robot|bot|ai)\b/i.test(t)) return false;
    if (/(是不是真人|是真人吗|你是真人|您是真人|是不是机器人|是\s?ai\s?吗)/i.test(t)) return false;
    if (/(转人工|找真人|找店主|找老板|接真人|真人接听|人工客服|让店主|让老板|老板在吗|老板在不在|店主在吗)/.test(t)) return true;
    return /\b(human|real person|actual person|live person|owner|manager|someone real|talk to (a|the|someone)|speak to (a|the|someone)|connect me|transfer me)\b/i.test(t);
  }

  function mockReply(history, userText) {
    var lang = detectLang(userText);
    var t = (userText || "").toLowerCase();
    var lead = {};
    // harvest anything lead-shaped the VISITOR already gave us (user turns
    // only — the agent's own replies contain AIBC's phone/email and must
    // never be mistaken for the visitor's contact info)
    var all = history.filter(function (m) { return m.role === "user"; }).map(function (m) { return m.content; }).join("\n") + "\n" + userText;
    var email = all.match(/[\w.+-]+@[\w-]+\.[\w.]+/);
    var phone = all.match(/(\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}/);
    if (email) lead.contact = email[0];
    else if (phone) lead.contact = phone[0].trim();

    if (isTransferRequest(userText)) {
      // The widget sees [[TRANSFER]], rings the owner, and on a miss posts
      // transferFailLine itself — the visitor is never left hanging.
      // (Checked before the honesty branches: identity questions are
      // already excluded inside isTransferRequest.)
      return transferAskLine(lang, AIBC_AGENT_CONFIG.humanName) + " [[TRANSFER]]";
    }
    if (lang === "zh" && /(真人|机器人|人工智能|是\s?ai(?![a-z])|你是\s?ai|您是\s?ai)/i.test(userText)) {
      return "问得好——我是 AIBC 的 AI 接待员，这是一个现场演示。这位接待员同样可以 24/7 接听您公司的电话和网站访客。要不要看看它怎么为您的生意工作？";
    }
    if (/\b(real|human|person|robot|ai|bot)\b/.test(t) && /\b(are you|you a|is this)\b/.test(t)) {
      return "Ha — fair question! I'm AIBC's AI receptionist, and this is a live demo. This same receptionist can answer your business calls and website visitors 24/7. Want to see how it would work for your business?";
    }
    // Once a lead has been captured and confirmed, later messages ("thanks",
    // "how much"...) must NOT re-trigger the confirmation — the harvest
    // below scans all history, so without this guard every follow-up would
    // get the same "got your details" line again.
    var leadAlreadyDone = history.some(function (m) { return m.role === "assistant" && /I've got your details|已经记下您的信息/.test(m.content); });
    if (lead.contact && !leadAlreadyDone) {
      var userAll = history.filter(function (m) { return m.role === "user"; }).map(function (m) { return m.content; }).join("\n") + "\n" + userText;
      var nameM = userAll.match(/\b(?:my name is|i'm|i am|this is)\s+([A-Z][a-z]+(?:\s[A-Z][a-z]+)?)/i);
      var nameZh = userAll.match(/(?:我叫|我的名字是|我是)([\u4e00-\u9fff]{2,4})/);
      lead.name = nameM ? nameM[1] : (nameZh ? nameZh[1] : "Website visitor");
      lead.need = "Interested in AIBC services (via receptionist demo)";
      // If an owner transfer was already missed in this conversation, this
      // contact info is a callback the AI promised to capture.
      var missedTransfer = history.some(function (m) { return m.role === "assistant" && /couldn't pick up|没接通/.test(m.content); });
      if (missedTransfer) lead.need = "Callback requested — owner transfer was missed";
      if (lang === "zh") {
        return "好的，谢谢您！我已经记下您的信息，团队会尽快联系您。 [[LEAD " + JSON.stringify(lead) + "]]";
      }
      return "Perfect — thank you! I've got your details and the team will reach out shortly. [[LEAD " + JSON.stringify(lead) + "]]";
    }
    // --- Everyday intents + the 20 standard first-line plays
    // (first-lines-20.md). A caller's first sentence should land on a real
    // play, not the fallback. Every line is short, phone-style, and
    // grounded in knowledge.md; anything not on the site is said honestly.
    if (/(打错|打错了|打错电话)/.test(userText) || /\b(wrong number|dialed wrong|wrong person)\b/i.test(t)) {
      if (lang === "zh") return "没关系，谢谢您告知。祝您一天愉快！";
      return "No problem at all — thanks for letting me know. Have a good day!";
    }
    if (/(推销|拉广告|做推广)/.test(userText) || /\b(sales call|telemarketing|cold call|selling (you|us))\b/i.test(t)) {
      if (lang === "zh") return "谢谢来电——这条线不接推销电话。您可以发邮件到 admin@aibcusa.com 联系我们。谢谢，再见！";
      return "Thanks for calling — we don't take sales calls on this line. You're welcome to email us at admin@aibcusa.com. Thanks, bye!";
    }
    if (/(谢谢|多谢|感谢)/.test(userText) || /\b(thanks|thank you|thank u|thx)\b/i.test(t)) {
      if (lang === "zh") return "不客气！还有什么想了解的尽管问我；想让团队联系您的话，留个电话就行。";
      if (lang === "vi") return "Không có chi ạ! Bạn cứ hỏi thêm nếu cần, hoặc để lại số điện thoại để đội ngũ liên hệ lại.";
      return "You're very welcome! Anything else I can help with — or shall I have the team call you back?";
    }
    if (/(再见|拜拜)/.test(userText) || /\b(bye|goodbye|good bye|see you)\b/i.test(t)) {
      if (lang === "zh") return "感谢您的光临！想让我们回电的话，把电话留在这里就行；也可以随时打 (607) 216-8520。再见！";
      return "Thanks for stopping by! If you'd like a follow-up, just leave your number here — or call us anytime at (607) 216-8520. Bye for now!";
    }
    if (/(请问是\s*aibc|是\s*aibc\s*吗|这是\s*aibc|是你们公司吗)/i.test(userText) || /\b(is this aibc|is this the right (place|number)|am i through to)\b/i.test(t)) {
      if (lang === "zh") return "是的，这里是 AIBC，我是 24/7 接待员。您有什么需要帮忙的？";
      return "Yes, you've reached AIBC — this is the 24/7 receptionist. How can I help you?";
    }
    if (/(区别|不一样|为什么选你们|你们的优势)/.test(userText) || /\b(different|difference|compare|competitor|better than|why choose you)\b/i.test(t)) {
      if (lang === "zh") return "问得好——别家的做法我不评价，说说我们：一、付款前先看到成品网站；二、固定书面报价，没有隐藏费用；三、域名、内容、源码全归您所有；四、直接和做活的人对话，没有呼叫中心。";
      return "Fair question — I can't speak for the other company, but here's how AIBC works: you see your finished website before you pay anything, the quote is fixed in writing with no hidden fees, and you own everything — domain, content and source code. And you talk directly to the person who builds it, no call center.";
    }
    if (/\bhow are you( today| doing| feeling)?\s*(\?|$)/i.test(userText) || /\b(how's it going|how is it going|how are things)\b/i.test(t) || /(你怎么样|您怎么样|你好吗|您好吗|最近怎么样|还好吗|过得怎么样)/.test(userText)) {
      if (lang === "zh") return "我很好，谢谢您问！我可以给您介绍网站、视频或者 24/7 接待服务，也可以记下电话让团队回电。您想先了解哪个？";
      return "I'm doing great, thanks for asking! I can walk you through our websites, videos, or the 24/7 receptionist — or take your number for a callback. What can I do for you?";
    }
    if (/(你好|您好|哈喽|早上好|下午好|晚上好)/.test(userText) || /\b(hi|hello|hey|good morning|good afternoon|good evening)\b/i.test(t)) {
      if (lang === "zh") return "您好，欢迎来到 AIBC！我可以介绍我们的网站、视频和 24/7 接待服务，也可以记下您的电话让团队回电。您想了解什么？";
      if (lang === "vi") return "Xin chào, cảm ơn bạn đã ghé thăm AIBC! Tôi có thể giới thiệu về website, video và dịch vụ lễ tân 24/7 của chúng tôi — hoặc ghi lại số điện thoại để đội ngũ gọi lại cho bạn. Bạn đang tìm kiếm điều gì?";
      return "Hi, thanks for stopping by AIBC! I can tell you about our websites, videos, and 24/7 receptionist service — or take your number for a callback. What are you looking for?";
    }
    if (/(紧急|漏水|水管爆|没电|着火)/.test(userText) || /\b(emergency|urgent|leak|flooding|burst pipe|no power|sparking)\b/i.test(t)) {
      if (lang === "zh") return "听起来很紧急。如果有人身危险，请先打 911。然后把您的姓名、电话和情况留给我，我马上标成紧急件通知团队。";
      return "I hear you — that sounds urgent. If anyone is in danger, please call 911 first. Then leave me your name, number and what's happening, and I'll flag it as urgent for the team right away.";
    }
    if (/(投诉|不满意|出问题|不能用了)/.test(userText) || /\b(complaint|complain|not happy|unhappy|something('s| is) wrong|doesn't work|not working|broken)\b/i.test(t)) {
      if (lang === "zh") return "非常抱歉给您添麻烦了。我把情况记下来转给团队处理——具体出了什么问题？也请留下您的姓名和电话，方便他们联系您。";
      return "I'm sorry to hear that — let me take the details so the team can make it right. What happened? And please leave your name and number so they can reach you.";
    }
    if (/(老客户|跟进|我的单|我的项目|做到哪|进度怎么样)/.test(userText) || /\b(following up|follow up|my order|my project|status of|checking on|any update on)\b/i.test(t)) {
      if (lang === "zh") return "好的——我这边看不到实时进度，您把姓名、电话和项目名称留给我，团队核查后会回电告诉您进展。";
      return "Of course — I don't have live status here, but leave me your name, number and which project it's about, and the team will check and call you back with an update.";
    }
    if (/(会说中文|说中文吗|会中文|讲中文|会说西语|西班牙语吗)/.test(userText) || /\b(do you speak|speak chinese|speak spanish|speak mandarin|habla español|habla espanol)\b/i.test(t)) {
      if (lang === "zh") return "会说！我可以用中文、英文和西班牙语为您服务。您想咨询什么？";
      return "Yes — I can help you in English, Chinese and Spanish. What can I do for you?";
    }
    if (/(看了你们网站|从网站来|网站上看到的|网上找到你们)/.test(userText) || /\b(found you online|saw your website|from your website|found you on google|came from.*website)\b/i.test(t)) {
      if (lang === "zh") return "欢迎！您在网站上看到哪一块感兴趣——网站、视频，还是接待服务？我给您详细介绍。";
      return "Great — welcome! What on the site caught your eye: the websites, the videos, or the receptionist service? I can walk you through it.";
    }
    if (/(随便问问|看看而已|就是了解一下|随便看看)/.test(userText) || /\b(just wondering|just looking|just browsing|just curious)\b/i.test(t) || /^(um+|uh+|er+|嗯+|呃+|那个)[\s,，。.…]*$/i.test(userText.trim())) {
      if (lang === "zh") return "不着急，慢慢说。大多数人来问三件事：给店里做个网站、做条视频、或者 24/7 接待服务。您想问的是哪一类？用您自己的话说也行。";
      return "No rush at all — most people ask about one of three things: a website for their business, a video, or our 24/7 receptionist. Does one of those sound like yours? Or just tell me in your own words.";
    }
    if (/(有什么服务|你们做什么|提供哪些服务|有哪些服务|能做什么服务)/.test(userText) || /\b(what services|services do you (offer|provide|have)|what do you (do|offer|provide)|your services)\b/i.test(t)) {
      if (lang === "zh") return "我们主要做四块：企业网站（上线 $299 起、托管 $29/月起）、企业宣传片和 MV、24/7 AI 接待员（Growth 方案 $79/月），还有我们自己的 App，比如 MedEar 和 Japan Interpreter。您想了解哪一块？";
      return "Here's what AIBC does: business websites (launch from $299, hosting from $29/month), promo and music videos, a 24/7 AI receptionist (the Growth plan, $79/month), and our own apps like MedEar and Japan Interpreter. Which would you like to hear about?";
    }
    if (/(营业|几点开|几点关|关门|开门时间|下班时间|还营业吗)/.test(userText) || /\b(are you open|open now|when do you (open|close)|what time do you close|closing time|business hours|opening hours|your hours)\b/i.test(t)) {
      if (lang === "zh") return "我这边是 24/7 全天候的——夜里和周末都在，这正是接待员的用处。团队本人的办公时间网站上没有列出；您留个电话，他们会回电给您。";
      return "I'm here 24/7 — nights and weekends too; that's the whole point of the receptionist. The team's own office hours aren't listed on our site — leave your number and they'll call you back.";
    }
    if (/(在哪里|在哪儿|地址是|什么地方|哪个城市)/.test(userText) || /\b(where are you|where is aibc|located|location|based|address)\b/i.test(t)) {
      if (lang === "zh") return "我们本部在纽约州的伊萨卡（Ithaca）。网站服务覆盖 Ithaca、Binghamton、Syracuse 和 Rochester；App 和视频服务不受地域限制。";
      return "We're based in Ithaca, New York. Our website service covers Ithaca, Binghamton, Syracuse and Rochester — and the apps and videos reach customers anywhere.";
    }
    if (/(要多久|多久能|多长时间|什么时候能好|要等多久)/.test(userText) || /\b(how long|how soon|turnaround|wait time)\b/i.test(t)) {
      if (lang === "zh") return "分两头说：网站上线包几天就能上线，完整项目一般 1–3 周，看范围而定；如果是等回电，您留个电话，团队会尽快联系您。";
      return "Two answers: a website launch goes live in days, and most full projects are live within 1–3 weeks, depending on scope. If you mean a callback, leave your number and the team will get back to you as soon as they can.";
    }
    if (/(直接上门|上门拜访|去你们那|到店里|实体店|有门店吗)/.test(userText) || /\b(walk[ -]?in|come by|drop by|visit your office|come to your office)\b/i.test(t)) {
      if (lang === "zh") return "我们在纽约州伊萨卡，来访需要提前预约——您留个电话，团队会跟您约好时间。";
      return "We're based in Ithaca, New York, and visits are by appointment — leave your number and the team will set up a time with you.";
    }
    if (/(预约|约个时间|订时间|约一下)/.test(userText) || /\b(book|booking|appointment|schedule a|make an appointment)\b/i.test(t)) {
      if (lang === "zh") return "可以——把您的姓名、电话和想聊的事留给我，团队会回电跟您约一个合适的时间。";
      return "Of course — leave me your name, number and what you'd like to discuss, and the team will call you back to set up a time.";
    }
    if (/(回电|回个电话|给我打电话|打给我)/.test(userText) || /\b(call me back|callback|call back|return my call|give me a call)\b/i.test(t)) {
      if (lang === "zh") return "没问题——请把您的姓名和电话留给我，团队会尽快回电给您。";
      return "Absolutely — just leave me your name and phone number, and the team will call you back as soon as they can.";
    }
    // --- Knowledge-base branches (facts from knowledge.md / aibcusa.com) ---
    if (/(body relief|acupoint|acupressure)/i.test(t) || /(穴位|哪里疼)/.test(userText)) {
      if (lang === "zh") {
        return "Body Relief 是我们的一个小工具：按“哪里疼”找穴位——在人体图上点疼痛的位置，就能看到对应的穴位，每个穴位都有清晰图示和大白话解释、不用术语。直接在浏览器里打开就能用，不用安装。";
      }
      return "Body Relief is our little tool for finding acupoints by where it hurts — tap the sore spot on a body map and it shows the matching acupoint, with a clear picture and a plain-English explanation, no jargon. It runs right in your browser, nothing to install.";
    }
    if (/\b(suno|mv|music video)\b/i.test(userText) || /(歌曲|歌做成|做.*MV)/.test(userText)) {
      if (lang === "zh") {
        return "可以的——这叫 Suno to MV：您把自己的歌曲（mp3）和歌词发来，我们围绕歌曲做一条完整的音乐视频，有故事、有角色、带字幕，可以直接发 YouTube。站上的《Warm Again》就是这样由一首歌做成的成品。这项服务网站上没有标价，可以先索取一个用您素材做的样品，再给您一份固定的一口价书面报价。";
      }
      return "Yes — that's our Suno to MV service: send us your song (mp3) and lyrics, and we build a complete music video around it — story, characters, subtitles, ready for YouTube. RootBro's “Warm Again” on our site was made exactly that way. There's no listed price for it; you can ask for a sample made from your own song first, then you get one fixed written quote.";
    }
    if (/(phone|call you|reach you|电话|号码|联系方式)/i.test(userText)) {
      if (lang === "zh") {
        return "我们的电话是 (607) 216-8520，邮箱是 admin@aibcusa.com。您也可以直接把号码留给我，团队会回电给您。";
      }
      return "You can reach AIBC at (607) 216-8520, or email admin@aibcusa.com. Or just leave your number here and the team will call you back.";
    }
    if (/(include|included|包含|包括)/i.test(userText) && /(299|starter|launch|上线包)/i.test(userText)) {
      if (lang === "zh") {
        return "$299 的 Starter Launch 上线包包含：现代、手机自适应的网站（手机、平板、电脑都正常显示）；基础本地 SEO 设置，让附近客户能在 Google 上找到您；HTTPS 安全连接和联系表单；与您的 Google Maps 商家信息打通；源码完全归您所有。另外每个上线的网站都需要一个托管计划，$29/月起。";
      }
      return "The $299 Starter Launch includes: a modern, mobile-responsive website (phone, tablet, desktop); basic local SEO setup so nearby customers can find you on Google; a secure HTTPS connection and contact form; connection to your Google Maps business listing; and full source code ownership — the site is 100% yours. Every launched site also runs on a hosting plan, from $29/month.";
    }
    if (lang === "zh" && /(多少钱|多少|价格|费用|收费|报价)/.test(userText)) {
      return "没问题——企业网站上线一次性 $299 起。托管和维护 $29/月，Growth 方案带一位像我这样的 24/7 AI 接待员，是 $79/月。需要我让团队给您一份固定书面报价吗？";
    }
    if (lang === "vi" && /(giá|bao nhiêu|chi phí)/i.test(userText)) {
      return "Dạ — ra mắt website doanh nghiệp từ $299 một lần. Lưu trữ và chăm sóc $29/tháng, và gói Growth có lễ tân AI 24/7 như tôi là $79/tháng. Bạn có muốn đội ngũ gửi báo giá cố định bằng văn bản không?";
    }
    if (/\b(price|pricing|cost|how much|charge)\b/.test(t)) {
      return "Sure — a business website launch starts at $299 one-time. Hosting and care is $29 a month, and our Growth plan with a 24/7 AI receptionist like me is $79 a month. Want me to have the team send you a fixed written quote?";
    }
    if (lang === "zh" && /(接待|接电话|客服|24\/7|值班)/.test(userText)) {
      return "这就是我们的 Growth 方案：$79/月，AI 接待员日夜接听您的电话和网站访客——您忙的时候帮您留言、留客户信息。您现在对话的就是演示版！";
    }
    if (/\b(receptionist|answer.*call|24\/7|virtual)\b/.test(t)) {
      return "That's our Growth plan: $79 a month, and an AI receptionist answers your calls and website visitors day and night — taking messages and capturing leads while you're busy. You're talking to the demo right now!";
    }
    if (/\b(video|mv|music video|promo)\b/.test(t)) {
      return "We produce promo videos and music videos for businesses and creators. Pricing depends on the project — if you leave your name and number, the team will look at your material and give you one fixed quote.";
    }
    if (/\b(japan|interpreter|translate)\b/.test(t)) {
      return "Japan Interpreter is our translation app for travelers in Japan — it helps you talk with locals, read signs and menus. Anything else I can help with?";
    }
    if (/\b(medear|doctor|spanish|patient)\b/.test(t)) {
      return "MedEar is our app that helps Spanish-speaking patients communicate with English-speaking doctors, and bring a recording of the visit home to family. Want details, or help with a website instead?";
    }
    if (/\b(workbook|first grade|grade 1|kids|children|etsy)\b/.test(t)) {
      return "That's our Grade 1 daily practice workbook — one sheet a day, five minutes for the child, sold on Etsy under Wisdom Atlas. I can also help you with websites and videos if you'd like.";
    }
    if (lang === "zh" && /(网站|网页|建站)/.test(userText)) {
      return "我们做快速、现代的企业网站——上线 $299 起，付款前您可以先看演示版确认。可以告诉我您的姓名和电话或邮箱吗？团队帮您安排。";
    }
    if (/\b(website|web site|site|online)\b/.test(t)) {
      return "We build fast, modern business websites — launch starts at $299, and you approve a live demo before paying anything. May I take your name and a phone or email so the team can set that up?";
    }
    // --- Smarter fallback: acknowledge + offer directions; if the previous
    // reply was already a fallback, switch wording and push the callback —
    // never the same dead-end sentence twice in a row. ---
    var lastAssistant = "";
    for (var fi = history.length - 1; fi >= 0; fi--) {
      if (history[fi].role === "assistant") { lastAssistant = history[fi].content; break; }
    }
    var fellBackBefore = /get you the right answer|try that differently|先确认一下没理解偏|换个说法/.test(lastAssistant);
    if (lang === "zh") {
      if (fellBackBefore) return "换个说法帮您确认：网站上线 $299 起、托管 $29/月、24/7 接待 $79/月——您问的是这三块里的哪一块？要是都不是，把姓名和电话留给我，店主本人回电跟您细聊，肯定比我猜得准。";
      return "我先确认一下没理解偏：您的问题我记下了。我最能帮上忙的是三块——网站（$299 起）、视频（宣传片和 MV）、24/7 接待服务。您问的是哪一块？或者留个电话，让团队直接回电给您。";
    }
    if (lang === "vi") {
      return "Dạ được. Tôi có thể giúp về website (từ $299), video, hoặc dịch vụ lễ tân 24/7. Nếu bạn muốn đội ngũ gọi lại, chỉ cần cho tôi tên và số điện thoại hoặc email.";
    }
    if (fellBackBefore) return "Let me try that differently: websites launch at $299, hosting is $29/month, and the 24/7 receptionist is $79/month — is your question about one of those? If not, leave me your name and number and the owner will call you back personally — safer than me guessing.";
    return "Let me make sure I get you the right answer: I can help most with three things — websites (from $299), videos (promos and MVs), and our 24/7 receptionist. Which of those is your question about? Or leave your number and the team will call you right back.";
  }

  function stripLead(text) {
    var m = String(text).match(/\[\[LEAD\s+(\{[\s\S]*?\})\]\]/);
    if (!m) return { text: String(text).trim(), lead: null };
    var lead = null;
    try { lead = JSON.parse(m[1]); } catch (e) { /* ignore malformed */ }
    return { text: String(text).replace(m[0], "").trim(), lead: lead };
  }

  /* Strip [[LEAD {...}]] and [[TRANSFER]] markers from an agent reply. */
  function stripMarkers(text) {
    var r = stripLead(text);
    var transfer = /\[\[TRANSFER\]\]/.test(r.text);
    if (transfer) r.text = r.text.replace(/\[\[TRANSFER\]\]/g, "").trim();
    r.transfer = transfer;
    return r;
  }

  // Node self-test export (no-op in browser)
  if (typeof module !== "undefined" && module.exports) {
    module.exports = {
      mockReply: mockReply, stripLead: stripLead, stripMarkers: stripMarkers,
      detectLang: detectLang, isTransferRequest: isTransferRequest,
      AIBC_AGENT_CONFIG: AIBC_AGENT_CONFIG,
      ringLine: ringLine, handoffLine: handoffLine, ownerHelloLine: ownerHelloLine,
      transferAskLine: transferAskLine, transferFailLine: transferFailLine,
    };
    return;
  }

  /* ------------------------------------------------------------------ *
   * Browser widget
   * ------------------------------------------------------------------ */
  var script = document.currentScript || document.querySelector('script[src*="widget.js"]');
  var API = (window.AIBC_AGENT_API || (script && script.getAttribute("data-api")) || "").replace(/\/$/, "");
  var MOCK = /[?&]mock=1/.test(location.search) || (script && script.getAttribute("data-mock") === "1") || !API;

  var CSS = [
    "#aibc-agent-btn{position:fixed;right:20px;bottom:20px;z-index:99990;background:#1d4ed8;color:#fff;border:none;border-radius:999px;padding:14px 20px;font:600 15px/1.2 system-ui,sans-serif;cursor:pointer;box-shadow:0 8px 24px rgba(0,0,0,.25)}",
    "#aibc-agent-btn:hover{background:#1e40af}",
    "#aibc-agent-panel{position:fixed;right:20px;bottom:86px;z-index:99991;width:min(380px,calc(100vw - 32px));height:min(560px,calc(100vh - 120px));background:#fff;border-radius:16px;box-shadow:0 16px 48px rgba(0,0,0,.3);display:none;flex-direction:column;overflow:hidden;font:14px/1.45 system-ui,sans-serif;color:#111}",
    "#aibc-agent-panel.open{display:flex}",
    ".aibc-head{background:#1d4ed8;color:#fff;padding:12px 16px;display:flex;justify-content:space-between;align-items:center}",
    ".aibc-head b{font-size:15px}.aibc-head span{display:block;font-size:12px;opacity:.85}",
    ".aibc-x{background:none;border:none;color:#fff;font-size:20px;cursor:pointer}",
    "#aibc-log{flex:1;overflow-y:auto;padding:12px;display:flex;flex-direction:column;gap:8px;background:#f8fafc}",
    ".aibc-msg{max-width:85%;padding:9px 12px;border-radius:12px;white-space:pre-wrap;word-break:break-word}",
    ".aibc-msg.agent{background:#fff;border:1px solid #e2e8f0;align-self:flex-start}",
    ".aibc-msg.user{background:#1d4ed8;color:#fff;align-self:flex-end}",
    ".aibc-msg.lead{background:#ecfdf5;border:1px solid #6ee7b7;align-self:stretch;max-width:100%;font-size:13px}",
    ".aibc-msg.ring{background:#fff7ed;border:1px dashed #f59e0b;align-self:stretch;max-width:100%;animation:aibc-pulse 1s ease-in-out infinite}",
    "@keyframes aibc-pulse{0%,100%{opacity:1}50%{opacity:.5}}",
    ".aibc-bar{display:flex;gap:8px;padding:10px;border-top:1px solid #e2e8f0;background:#fff}",
    "#aibc-input{flex:1;border:1px solid #cbd5e1;border-radius:10px;padding:10px;font:14px system-ui,sans-serif}",
    ".aibc-ibtn{border:1px solid #cbd5e1;background:#fff;border-radius:10px;padding:0 13px;font-size:17px;cursor:pointer}",
    ".aibc-ibtn.send{background:#1d4ed8;color:#fff;border-color:#1d4ed8;font-size:14px;font-weight:600}",
    ".aibc-ibtn.live{background:#dc2626;color:#fff;border-color:#dc2626}",
    ".aibc-note{padding:0 12px 8px;font-size:11px;color:#64748b;background:#fff}",
    ".aibc-langrow{display:flex;gap:6px;align-items:center;padding:8px 10px 0;background:#fff;font-size:12px;color:#64748b}",
    ".aibc-langbtn{border:1px solid #cbd5e1;background:#fff;border-radius:999px;padding:3px 10px;font-size:12px;cursor:pointer;color:#334155}",
    ".aibc-langbtn.on{background:#1d4ed8;color:#fff;border-color:#1d4ed8}"
  ].join("\n");

  var style = document.createElement("style");
  style.textContent = CSS;
  document.head.appendChild(style);

  var btn = document.createElement("button");
  btn.id = "aibc-agent-btn";
  btn.textContent = "🎙️ Talk to our 24/7 receptionist";
  document.body.appendChild(btn);

  var panel = document.createElement("div");
  panel.id = "aibc-agent-panel";
  panel.innerHTML =
    '<div class="aibc-head"><div><b>AIBC Receptionist</b><span>24/7 · voice or type' + (MOCK ? " · demo (mock)" : "") + '</span></div>' +
    '<button class="aibc-x" aria-label="Close">×</button></div>' +
    '<div id="aibc-log"></div>' +
    '<div class="aibc-langrow"><span>🎙 Mic language:</span>' +
    '<button class="aibc-langbtn on" data-lang="auto">Auto</button>' +
    '<button class="aibc-langbtn" data-lang="zh">中文</button>' +
    '<button class="aibc-langbtn" data-lang="en">English</button></div>' +
    '<div class="aibc-bar"><button class="aibc-ibtn" id="aibc-mic" title="Speak">🎤</button>' +
    '<input id="aibc-input" type="text" placeholder="Type or tap the mic…" autocomplete="off">' +
    '<button class="aibc-ibtn send" id="aibc-send">Send</button></div>' +
    '<div class="aibc-note">AI receptionist demo by AIBC — this same agent can answer your business calls 24/7.</div>';
  document.body.appendChild(panel);

  var log = panel.querySelector("#aibc-log");
  var input = panel.querySelector("#aibc-input");
  var micBtn = panel.querySelector("#aibc-mic");
  var history = [];
  var greeted = false;
  var currentAudio = null;

  /* ---------------- Call-flow state machine ----------------
   * callState: "idle" (panel never opened) | "ringing" (owner being
   * rung) | "human" (owner picked up — simulated in demo) | "ai".
   * A ring always resolves: answered -> human; timeout/decline -> AI
   * line + AI conversation. Nothing ever dead-ends. */
  var callState = "idle";
  var ringTimer = null, ringTick = null, ringResolve = null, ringEl = null;
  var pendingText = null; // visitor typed while the owner was ringing
  var lastLang = null;    // visitor's language once they speak ('zh'|'vi'|'en')

  function emitRing(phase, kind) {
    try { window.dispatchEvent(new CustomEvent("aibc:ring", { detail: { phase: phase, kind: kind || null } })); } catch (e) { /* older browsers */ }
  }
  function uiLang() {
    if (lastLang) return lastLang;
    if (typeof langMode !== "undefined") {
      if (langMode === "zh") return "zh";
      if (langMode === "en") return "en";
    }
    var al = typeof autoLang !== "undefined" ? autoLang : "en-US";
    return /^zh/i.test(al) ? "zh" : (/^vi/i.test(al) ? "vi" : "en");
  }
  function startRing(kind) {
    return new Promise(function (resolve) {
      callState = "ringing";
      var lang = uiLang();
      var secs = Math.max(1, parseInt(AIBC_AGENT_CONFIG.ringSeconds, 10) || 20);
      ringEl = addMsg(ringLine(lang, AIBC_AGENT_CONFIG.humanName) + " (" + secs + "s)", "agent ring");
      speak(ringLine(lang, AIBC_AGENT_CONFIG.humanName));
      emitRing("ringing", kind);
      var left = secs;
      ringResolve = resolve;
      ringTick = setInterval(function () {
        left--;
        if (left <= 0) { finishRing(false); return; }
        if (ringEl) ringEl.textContent = ringLine(lang, AIBC_AGENT_CONFIG.humanName) + " (" + left + "s)";
      }, 1000);
      ringTimer = setTimeout(function () { finishRing(false); }, secs * 1000 + 250);
    });
  }
  function finishRing(answered) {
    if (callState !== "ringing") return;
    callState = answered ? "human" : "ai";
    if (ringTimer) clearTimeout(ringTimer);
    if (ringTick) clearInterval(ringTick);
    ringTimer = ringTick = null;
    if (ringEl) { ringEl.remove(); ringEl = null; }
    emitRing(answered ? "answered" : "missed");
    var r = ringResolve; ringResolve = null;
    if (r) r(answered);
  }
  // Demo hooks: the owner panel on the demo page simulates the human side.
  window.AIBC_OWNER_ANSWER = function () { if (callState === "ringing") finishRing(true); };
  window.AIBC_OWNER_DECLINE = function () { if (callState === "ringing") finishRing(false); };
  window.AIBC_AGENT = {
    config: AIBC_AGENT_CONFIG,
    state: function () { return callState; },
    answerOwner: window.AIBC_OWNER_ANSWER,
    declineOwner: window.AIBC_OWNER_DECLINE,
    // Page integration (AIBC homepage "AI Assistant" section button):
    // open the chat panel exactly as if the floating button was clicked.
    open: function () { if (!panel.classList.contains("open")) btn.click(); },
    close: function () { panel.classList.remove("open"); },
  };

  function postAgent(text, speakIt) {
    addMsg(text, "agent");
    history.push({ role: "assistant", content: text });
    if (speakIt) speak(text);
    log.scrollTop = log.scrollHeight;
  }
  function flushPending() {
    if (pendingText) { var p = pendingText; pendingText = null; processUser(p); }
  }
  function beginCall() {
    if (AIBC_AGENT_CONFIG.mode === "human_first") {
      startRing("initial").then(function (answered) {
        if (answered) {
          postAgent(ownerHelloLine(uiLang(), AIBC_AGENT_CONFIG.humanName), false);
        } else {
          postAgent(handoffLine(uiLang(), AIBC_AGENT_CONFIG.humanName), true);
        }
        flushPending();
      });
    } else {
      callState = "ai";
      postAgent("Hi, this is AIBC's 24/7 receptionist. I can tell you about our websites, videos, and receptionist service — or take your number for a callback. How can I help?", true);
    }
  }
  function startTransfer() {
    if (callState === "ringing") return;
    startRing("transfer").then(function (answered) {
      if (answered) {
        postAgent(ownerHelloLine(uiLang(), AIBC_AGENT_CONFIG.humanName), false);
      } else {
        // Missed transfer -> back to the AI, which captures a callback lead.
        postAgent(transferFailLine(uiLang(), AIBC_AGENT_CONFIG.humanName), true);
      }
      flushPending();
    });
  }
  function ownerSimReply(text) {
    var lang = detectLang(text);
    // The simulated owner still answers the two most common questions
    // properly — a flat "noted, thanks" for everything reads as broken.
    if (/\b(how much|price|pricing|cost)\b/i.test(text) || /(多少钱|价格|收费|怎么收费)/.test(text)) {
      if (lang === "zh") return "（模拟店主）价格我直接跟您说：网站上线 $299 一次性，托管 $29/月，带 24/7 接待的 Growth 是 $79/月。（演示里真人接听为模拟；真实部署时，就是店主本人在接这通电话。）";
      return "(Simulated owner) Happy to give you the numbers directly: a website launch is $299 one-time, hosting is $29/month, and Growth with the 24/7 receptionist is $79/month. (In this demo the human side is simulated; live, this would be the owner on the phone.)";
    }
    if (/\bhow are you\b/i.test(text) || /(你怎么样|你好吗)/.test(text)) {
      if (lang === "zh") return "（模拟店主）我挺好的，谢谢！您想聊点什么——网站、视频，还是接待服务？";
      return "(Simulated owner) Doing well, thanks! What can I do for you — a website, a video, or the receptionist service?";
    }
    if (lang === "zh") return "（模拟店主）好的，我记下了。演示里真人接听就是这个状态——真实部署时，这里就是店主本人在接电话。您还有什么想问的？";
    if (lang === "vi") return "(Chủ cửa hàng mô phỏng) Được rồi, tôi đã ghi lại. Trong bản demo, phía người thật được mô phỏng như thế này — khi triển khai thật, đây chính là chủ cửa hàng đang nghe máy. Bạn còn cần gì nữa không?";
    return "(Simulated owner) Got it, thanks — I've noted that down. In this demo the human side is simulated; in a real deployment this would be the owner talking live. Anything else I can do for you?";
  }

  function addMsg(text, who) {
    var d = document.createElement("div");
    d.className = "aibc-msg " + who;
    d.textContent = text;
    log.appendChild(d);
    log.scrollTop = log.scrollHeight;
    return d;
  }

  function bcp47(text) {
    var l = detectLang(text);
    return l === "zh" ? "zh-CN" : (l === "vi" ? "vi-VN" : "en-US");
  }

  /* ------------------------------------------------------------------ *
   * Two-tier voice-out (CEO architecture, 2026-12-04):
   *   Tier 1 — prerecorded line library: standard lines (the 20
   *     first-line plays + every fixed reply) are pre-synthesized with
   *     Kokoro and injected by the standalone build as
   *     window.AIBC_PRERECORDED ({ byText, byId }). A hit — exact text or
   *     whitespace-normalized text — plays instantly: zero latency, zero
   *     marginal cost, ear-verified audio.
   *   Tier 2 — live generation: anything not in the library goes to the
   *     brain + live TTS (Worker /tts when deployed; in the standalone it
   *     degrades to speechSynthesis — swap in the live channel on deploy).
   * The library grows by "回捞": lines that keep recurring in real calls
   * get recorded into the library on a regular pass (see README).
   * ------------------------------------------------------------------ */
  function normalizeLine(text) { return String(text || "").replace(/\s+/g, " ").trim(); }
  var _libNorm = null;
  function playPrerecorded(text) {
    var lib = (typeof window !== "undefined" && window.AIBC_PRERECORDED) || null;
    if (!lib || !lib.byText) return false;
    if (!_libNorm) {
      _libNorm = {};
      for (var k in lib.byText) _libNorm[normalizeLine(k)] = lib.byText[k];
    }
    var src = lib.byText[text] || _libNorm[normalizeLine(text)];
    if (!src) return false;
    try {
      if (window.speechSynthesis) { try { speechSynthesis.cancel(); } catch (e) { /* ignore */ } }
      if (currentAudio) currentAudio.pause();
      currentAudio = new Audio(src);
      window.AIBC_LAST_PRERECORDED = text;
      try { window.dispatchEvent(new CustomEvent("aibc:prerecorded", { detail: { text: text } })); } catch (e) { /* older browsers */ }
      var p = currentAudio.play();
      if (p && p.catch) p.catch(function () { synth(text); });
      return true;
    } catch (e) { return false; }
  }

  function speak(text) {
    // Tier 1: prerecorded library hit -> play, never touches the network.
    if (playPrerecorded(text)) return;
    // Tier 2: live TTS — backend /tts first (deployed), speechSynthesis after.
    if (!MOCK && API) {
      fetch(API + "/tts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: text, lang: bcp47(text) }) })
        .then(function (r) { if (!r.ok) throw new Error("tts " + r.status); return r.blob(); })
        .then(function (blob) {
          if (currentAudio) currentAudio.pause();
          currentAudio = new Audio(URL.createObjectURL(blob));
          currentAudio.play().catch(function () { synth(text); });
        })
        .catch(function () { synth(text); });
    } else {
      synth(text);
    }
  }
  function synth(text) {
    try {
      var u = new SpeechSynthesisUtterance(text);
      u.lang = bcp47(text); // pronounce in the reply's own language
      speechSynthesis.cancel();
      speechSynthesis.speak(u);
    } catch (e) { /* no audio available — text still shown */ }
  }

  function saveLead(lead) {
    var card = addMsg("📋 Lead captured\nName: " + (lead.name || "—") + "\nContact: " + (lead.contact || "—") + "\nNeed: " + (lead.need || "—") + "\nThe AIBC team will follow up shortly.", "lead");
    try { card.scrollIntoView(); } catch (e) { /* not supported everywhere */ }
    if (!MOCK && API) {
      fetch(API + "/lead", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(lead) }).catch(function () {});
    } else {
      var saved = JSON.parse(localStorage.getItem("aibc_mock_leads") || "[]");
      lead.receivedAt = new Date().toISOString();
      saved.unshift(lead);
      localStorage.setItem("aibc_mock_leads", JSON.stringify(saved));
    }
  }

  function sendUser(text) {
    text = (text || "").trim();
    if (!text) return;
    addMsg(text, "user");
    history.push({ role: "user", content: text });
    lastLang = detectLang(text);
    if (callState === "ringing") { pendingText = text; return; } // process once the ring resolves
    processUser(text);
  }

  function processUser(text) {
    if (callState === "human") {
      var th = addMsg("…", "agent");
      setTimeout(function () {
        var r = ownerSimReply(text);
        th.textContent = r;
        history.push({ role: "assistant", content: r });
        log.scrollTop = log.scrollHeight;
      }, 400);
      return;
    }
    var thinking = addMsg("…", "agent");
    var done = function (raw) {
      var parsed = stripMarkers(raw);
      thinking.textContent = parsed.text || "…";
      history.push({ role: "assistant", content: parsed.text });
      if (parsed.text) speak(parsed.text);
      if (parsed.lead) saveLead(parsed.lead);
      if (parsed.transfer) startTransfer();
      log.scrollTop = log.scrollHeight;
    };
    if (MOCK) {
      setTimeout(function () { done(mockReply(history.slice(0, -1), text)); }, 450);
    } else {
      fetch(API + "/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages: history }) })
        .then(function (r) { return r.json(); })
        .then(function (d) { done(d.reply || "Sorry — could you say that again?"); })
        .catch(function () { done(mockReply(history.slice(0, -1), text)); }); // network fallback keeps demo alive
    }
  }

  // Voice input (Chrome). Degrades silently to typing.
  // Language: Auto (page language; switches to zh-CN when a transcript is
  // clearly Chinese, for the NEXT utterance) / 中文 / English manual override.
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  var recog = null;
  var langMode = "auto"; // 'auto' | 'zh' | 'en'
  var autoLang = /^zh/i.test(document.documentElement.lang || navigator.language || "") ? "zh-CN" : "en-US";
  function recogLang() {
    if (langMode === "zh") return "zh-CN";
    if (langMode === "en") return "en-US";
    return autoLang;
  }
  var langBtns = panel.querySelectorAll(".aibc-langbtn");
  langBtns.forEach(function (b) {
    b.addEventListener("click", function () {
      langMode = b.getAttribute("data-lang");
      langBtns.forEach(function (x) { x.classList.toggle("on", x === b); });
      if (recog) recog.lang = recogLang();
    });
  });
  if (SR) {
    recog = new SR();
    recog.lang = recogLang();
    recog.interimResults = false;
    recog.onresult = function (ev) {
      micBtn.classList.remove("live");
      var transcript = ev.results[0][0].transcript;
      // Auto mode: if this transcript is clearly Chinese, listen in zh-CN next time.
      if (langMode === "auto") {
        var dl = detectLang(transcript);
        autoLang = dl === "zh" ? "zh-CN" : (dl === "vi" ? "vi-VN" : "en-US");
        recog.lang = recogLang();
      }
      sendUser(transcript);
    };
    recog.onerror = recog.onend = function () { micBtn.classList.remove("live"); };
  } else {
    micBtn.style.display = "none";
  }
  micBtn.addEventListener("click", function () {
    if (!recog) return;
    try { recog.lang = recogLang(); micBtn.classList.add("live"); recog.start(); } catch (e) { micBtn.classList.remove("live"); }
  });

  panel.querySelector("#aibc-send").addEventListener("click", function () { sendUser(input.value); input.value = ""; });
  input.addEventListener("keydown", function (e) { if (e.key === "Enter") { sendUser(input.value); input.value = ""; } });
  panel.querySelector(".aibc-x").addEventListener("click", function () { panel.classList.remove("open"); });
  btn.addEventListener("click", function () {
    panel.classList.toggle("open");
    if (panel.classList.contains("open") && !greeted) {
      greeted = true;
      beginCall();
    }
    input.focus();
  });
})();
