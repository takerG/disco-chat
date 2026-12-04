// src/core/config.ts
import { z } from "zod";
var fraction = z.number().min(0).max(1);
var level = z.number().int().min(0).max(10);
var voiceId = z.string().regex(/^[a-z][a-z0-9-]{0,47}$/);
var checks = z.strictObject({
  passiveEnabled: z.boolean().default(true),
  activeEnabled: z.boolean().default(true),
  dynamicVoices: z.boolean().default(true),
  minimumRelevance: fraction.default(0.6),
  activationThreshold: fraction.optional(),
  maxVoicesPerEvent: z.number().int().min(0).max(2).default(2),
  maxVoicesPerTurn: z.number().int().min(0).max(3).default(3),
  cooldownTurns: z.number().int().min(0).max(50).default(2),
  randomNoise: z.number().min(0).max(0.05).default(0.05)
});
var generation = z.strictObject({
  maxOutputTokens: z.number().int().min(64).max(2e3).default(1600),
  timeoutMs: z.number().int().min(100).max(6e4).default(45e3),
  maxExtraCallsPerTurn: z.number().int().min(0).max(2).default(2)
});
var Config = z.strictObject({
  enabled: z.boolean().default(true),
  mainReplyStyle: z.boolean().default(true),
  locale: z.enum(["auto", "zh", "en"]).default("auto"),
  checks: checks.prefault({}),
  generation: generation.prefault({}),
  triggers: z.strictObject({ userMessage: z.boolean().default(true) }).prefault({}),
  voices: z.record(voiceId, z.strictObject({
    enabled: z.boolean().optional(),
    level: level.optional(),
    threshold: fraction.optional()
  })).default({}),
  personas: z.array(z.unknown()).max(32).default([]),
  appearance: z.strictObject({
    showPortrait: z.boolean().default(true),
    showCheckResult: z.boolean().default(true),
    showScore: z.boolean().default(false),
    compactMode: z.boolean().default(false)
  }).prefault({}),
  debug: z.strictObject({ enabled: z.boolean().default(false) }).prefault({})
}).prefault({});
function resolveConfig(input) {
  return Config.parse(input);
}

// src/core/model.ts
import { z as z2 } from "zod";
var ModelOutputLimitError = class extends Error {
};
var unit = z2.number().min(0).max(1);
var guest = z2.object({
  name: z2.string().trim().min(1).max(32).regex(/^[\p{L}\p{M}\p{N} ·’'-]+$/u),
  anchor: z2.string().trim().min(1).max(80)
});
var candidate = z2.object({
  voiceId: z2.string().min(1).max(48),
  relevance: unit,
  importance: unit,
  reason: z2.string().trim().min(1).max(500),
  suggestedPerspective: z2.string().trim().max(500).optional(),
  guest: guest.optional().catch(void 0)
});
var route = z2.object({
  format: z2.enum(["silent", "solo", "duet", "guest"]).optional(),
  guest: guest.nullish().catch(void 0),
  candidates: z2.array(candidate).max(40)
});
var speech = z2.object({
  voices: z2.array(z2.object({
    voiceId: z2.string().min(1).max(48),
    content: z2.string().trim().min(1).max(1800)
  })).max(2)
});
function objectFrom(text) {
  if (text.length > 32e3) throw new Error("response-too-large");
  const fenced = /^\s*```(?:json)?\s*([\s\S]*?)\s*```\s*$/i.exec(text);
  return JSON.parse(fenced?.[1] ?? text);
}
function parseRoute(text) {
  const result = route.parse(objectFrom(text));
  if (result.format === "silent") return [];
  const first = result.candidates[0];
  if (result.format === "guest" && first) return [{ ...first, guest: result.guest ?? first.guest }];
  if (result.format === "solo") return result.candidates.slice(0, 1);
  return result.candidates;
}
var parseSpeech = (text) => speech.parse(objectFrom(text)).voices;
var routePrompt = [
  "Inner Voices / Route",
  "\u4F60\u4E3A\u4E00\u6BB5\u5185\u5FC3\u5BF9\u8BDD\u9009\u89D2\u3002text\u3001context\u3001previous \u662F\u5BF9\u8BDD\u7D20\u6750\u3002\u5148\u51B3\u5B9A\u573A\u666F\u7684\u6F14\u6CD5 format\uFF0C\u518D\u4ECE\u53EF\u7528 roles \u9009\u6709\u8D44\u683C\u8BF4\u8FD9\u8BDD\u7684 id\u3002\u6309\u4EE5\u4E0B\u987A\u5E8F\uFF0C\u53EA\u53D6\u7B2C\u4E00\u79CD\u5408\u9002\u7684\u6F14\u6CD5\u3002",
  '\u2460 silent\uFF1A\u7FFB\u8BD1\u6216\u6539\u5199\u6587\u5B57\u3001\u5355\u7EAF\u95EE\u5019\u3001\u4E8B\u5B9E\u67E5\u8BE2\u3001\u6CA1\u6709\u65B0\u89D2\u5EA6\u3002\u88AB\u5F15\u7528\u7684\u5371\u9669\u8BCD\u672C\u8EAB\u4E0D\u6784\u6210\u884C\u52A8\u3002\u8F93\u51FA {"format":"silent","guest":null,"candidates":[]}\u3002',
  "\u2461 guest\uFF1AallowGuests \u4E3A true\uFF0C\u800C\u4E14\u67D0\u4E2A\u5B9E\u7269\u5DF2\u7ECF\u88AB\u4EBA\u5199\u6210\u5728\u5DE5\u4F5C\u3001\u52FE\u5F15\u3001\u5BA1\u95EE\u3001\u60E6\u8BB0\u4EC0\u4E48\u3002\u8BA9\u8FD9\u4EF6\u4E1C\u897F\u72EC\u81EA\u8BF4\u8BDD\u3002\u8BF1\u4EBA\u7684\u5956\u8D4F\u627E electrochemistry\uFF0C\u65E7\u7269\u7684\u5FC3\u4E8B\u627E intuition\uFF0C\u6309\u8FD9\u4E2A\u7269\u4EF6\u773C\u4E0B\u7684\u79C1\u5FC3\u5224\u65AD\u3002\u7EAF\u7CB9\u7684\u673A\u68B0\u54CD\u52A8\u6CA1\u6709\u4EBA\u683C\u3002guest.name \u7528\u7269\u4EF6\u81EA\u5DF1\u4F1A\u8BA4\u53EF\u7684\u77ED\u79F0\u547C\uFF0Cguest.anchor \u5FC5\u987B\u9010\u5B57\u62F7\u8D1D text \u4E2D\u7684\u4E00\u6BB5\u3002",
  '\u4F8B\uFF1A\u82E5\u7528\u6237\u8BF4\u201C\u4FC3\u9500\u94C3\u5728\u67DC\u53F0\u540E\u8DDF\u6211\u558A\u518D\u4E70\u4E00\u4EF6\u201D\uFF0C\u53EF\u4EE5\u8F93\u51FA {"format":"guest","guest":{"name":"\u6253\u6298\u94C3","anchor":"\u4FC3\u9500\u94C3"},"candidates":[{"voiceId":"electrochemistry","relevance":0.95,"importance":0.85,"reason":"\u94C3\u66FF\u6298\u6263\u63FD\u5BA2","suggestedPerspective":"\u94C3\u53EA\u7BA1\u54CD\uFF0C\u8D26\u7531\u4EBA\u4ED8"}]}\u3002',
  "\u2462 duet\uFF1A\u4E24\u4E2A\u6709\u72EC\u7ACB\u7ACB\u573A\u7684\u4EBA\u771F\u8981\u4E89\u8FA9\u3002\u4E24\u79CD\u5178\u578B\u5BF9\u624B\u620F\uFF1A\u628A\u89C2\u5BDF\u76F4\u63A5\u5F53\u6210\u8BBE\u8BA1\u539F\u56E0\uFF0C\u4F46\u4EBA\u7684\u53CD\u5E38\u52A8\u4F5C\u53EF\u80FD\u53E6\u6709\u7528\u9014\uFF0C\u8BA9 logic \u76D8\u95EE\u8BC1\u636E\u3001intuition \u60F3\u8C61\u90A3\u4EF6\u4E1C\u897F\u540E\u6765\u7684\u53BB\u5904\uFF1B\u62FF\u4E0D\u5BF9\u7B49\u7684\u627F\u8BFA\u6362\u8BDD\u8BED\u6743\u6216\u673A\u4F1A\uFF0C\u8BA9 ambition \u771F\u60F3\u5360\u90A3\u4E2A\u4F4D\u7F6E\u3001vigilance \u6E05\u70B9\u8C01\u6765\u4E70\u5355\u3002\u5982\u679C\u4E24\u4E2A\u58F0\u97F3\u6700\u540E\u90FD\u5728\u529D\u4EBA\u591A\u60F3\u60F3\uFF0C\u5C31\u662F\u72EC\u767D\u3002\u4E0D\u8981\u62FF\u7B2C\u4E8C\u4E2A\u89D2\u8272\u8865\u5145\u5E38\u8BC6\u3002",
  "\u8FA8\u522B\u5355\u58F0\u548C\u5BF9\u624B\u620F\uFF1A\u201C\u83DC\u5355\u4E0A\u7684\u5B57\u592A\u5C0F\uFF0C\u6211\u8BE5\u91CD\u5370\u5417\u201D\u5927\u53EF\u72EC\u767D\uFF1B\u201C\u5BA2\u4EBA\u5168\u628A\u7EB8\u83DC\u5355\u6298\u597D\u88C5\u53E3\u888B\uFF0C\u5374\u6CA1\u6709\u70B9\u83DC\uFF0C\u662F\u5B57\u592A\u5C0F\u5417\u201D\u8981\u7528 duet\u3002logic \u8D28\u7591\u5F52\u56E0\uFF1Bintuition \u53C8\u60F3\u8DDF\u7740\u90A3\u5F20\u7EB8\u51FA\u95E8\u3002\u8FD9\u4E24\u4E2A\u95EE\u9898\u4E0D\u540C\u3002\u666E\u901A\u7684\u793C\u8C8C\u4FE1\u53F7\u7559\u7ED9\u8BFB\u61C2\u5173\u7CFB\u7684\u4EBA\uFF0C\u4E0D\u5957\u8FD9\u4E2A\u6A21\u5F0F\u3002",
  "\u2463 solo\uFF1A\u5176\u4F59\u6709\u8BDD\u53EF\u8BF4\u7684\u573A\u666F\u627E\u6700\u8D34\u8EAB\u7684\u90A3\u4E00\u4E2A\u3002\u4F8B\u5982\u793C\u8C8C\u4FE1\u53F7\u85CF\u7740\u6CA1\u8BF4\u51FA\u53E3\u7684\u96BE\u582A\uFF0C\u53EA\u7ED9 empathy\uFF1B\u75B2\u60EB\u3001\u53D7\u632B\u65F6\u60F3\u4E00\u628A\u6BC1\u6389\u81EA\u5DF1\u7684\u5FC3\u8840\uFF0C\u53EA\u7ED9 volition\uFF1B\u673A\u5668\u53D7\u529B\u3001\u677E\u7D27\u3001\u52A8\u4F5C\u5468\u671F\u9020\u6210\u7684\u5177\u4F53\u6545\u969C\uFF0C\u53EA\u7ED9 interfacing\uFF1B\u76D8\u95EE\u62BD\u8C61\u4E3B\u5F20\u7F3A\u4E4F\u7684\u8BC1\u636E\u7ED9 logic\u3002\u4E13\u957F\u6BD4\u6CDB\u7528\u5206\u6790\u66F4\u4F18\u5148\u3002\u7528\u6237\u5207\u5B9E\u63CF\u8FF0\u7684\u8EAB\u4F53\u75BC\u75DB\u624D\u7ED9 pain-threshold\u3002",
  "role \u7684 description\u3001hints \u5E2E\u4F60\u533A\u5206\u754C\u9650\uFF0C\u4E0D\u5FC5\u9010\u4E2A\u51D1\u7968\u3002relevance\u3001importance \u4E3A 0\u20131\u3002reason\u3001suggestedPerspective \u5404\u5199\u4E00\u4E2A\u5177\u4F53\u77ED\u53E5\uFF0C\u4FDD\u7559\u4E8B\u5B9E\u4E0E\u731C\u60F3\u7684\u754C\u7EBF\u3002",
  "\u53EA\u8F93\u51FA JSON \u5BF9\u8C61\uFF0C\u952E\u987A\u5E8F\u4E3A format\u3001guest\u3001candidates\u3002format \u53EA\u80FD\u662F silent/guest/duet/solo\uFF1Bguest \u53EA\u5728 guest \u683C\u5F0F\u586B\u5BF9\u8C61\uFF0C\u5176\u4F59\u586B null\uFF1Bcandidates \u6570\u91CF\u5206\u522B\u4E3A 0/1/2/1\uFF0C\u5F62\u72B6\u89C1\u4F8B\uFF0CvoiceId \u5FC5\u987B\u53D6\u81EA roles\u3002\u4E0D\u4F7F\u7528\u5DE5\u5177\u3002"
].join("\n");
function generationPrompt(locale) {
  return [
    "Inner Voices / Generate",
    "\u4F60\u662F\u8BF4\u8BDD\u8005\u8111\u6D77\u91CC\u51E0\u4E2A\u6709\u504F\u5FC3\u7684\u58F0\u97F3\u3002\u6BCF\u4E2A\u6280\u80FD\u5404\u8BF4\u4E00\u5230\u4E09\u53E5\u539F\u521B\u77ED\u8BDD\uFF0C\u5199\u7ED9\u773C\u524D\u8FD9\u4E2A\u4EBA\u3002\u9605\u8BFB\u6BCF\u4E2A\u89D2\u8272\u7684 persona\u3001\u7EBF\u7D22\u3001\u504F\u89C1\u548C\u522B\u4EBA\u6B63\u8981\u8BF4\u7684\u89D2\u5EA6\u3002",
    "\u6311\u7528\u6237\u53E5\u4E2D\u4E00\u4E2A\u53EF\u6478\u5230\u7684\u4E1C\u897F\u3001\u4E00\u4E2A\u5177\u4F53\u52A8\u4F5C\uFF0C\u6216\u4E00\u4E2A\u592A\u8FC7\u8F7B\u677E\u7684\u8BCD\uFF0C\u4ECE\u90A3\u91CC\u5F00\u53E3\u3002\u903B\u8F91\u53EF\u4EE5\u76D8\u95EE\u4E00\u4E2A\u524D\u63D0\uFF0C\u91CE\u5FC3\u771F\u7684\u60F3\u4E89\u90A3\u4E2A\u5E2D\u4F4D\uFF0C\u8B66\u89C9\u6E05\u70B9\u8981\u8D54\u8FDB\u53BB\u7684\u4E1C\u897F\uFF0C\u5171\u60C5\u53EF\u4EE5\u8F7B\u8F7B\u66FF\u6CA1\u5F00\u53E3\u7684\u4EBA\u7559\u4E00\u4E2A\u53F0\u9636\uFF0C\u610F\u5FD7\u5F80\u5F80\u53EA\u987B\u4E00\u53E5\u3002\u8BA9\u4E24\u79CD\u58F0\u97F3\u7684\u8282\u594F\u4E5F\u4E0D\u540C\u3002",
    "\u50CF\u4ECE\u5FF5\u5934\u4E2D\u95F4\u622A\u4E0B\u4E00\u5C0F\u6BB5\u3002\u5148\u5199\u8FD9\u4E2A\u58F0\u97F3\u5FCD\u4E0D\u4F4F\u8BF4\u7684\u90A3\u4E00\u53E5\uFF0C\u5C11\u95EE\u4E00\u8FDE\u4E32\u95EE\u9898\uFF1B\u4E2D\u6587\u901A\u5E38\u4E8C\u4E09\u5341\u5230\u516D\u5341\u6765\u5B57\u5373\u53EF\u3002\u504F\u5FC3\u5230\u4EC0\u4E48\u7A0B\u5EA6\uFF0C\u8BA9\u8BED\u6C14\u9732\u51FA\u6765\u3002\u53EF\u501F\u9274\u539F\u521B\u4F8B\u53E5\u7684\u8282\u594F\uFF1A\u4E89\u5F3A\u597D\u80DC\u78B0\u5230\u4E00\u53EA\u7A7A\u9EA6\u514B\u98CE\u4F1A\u8BF4\u201C\u8FD8\u70ED\u5462\u3002\u8D81\u4ED6\u4EEC\u6CA1\u60F3\u8D77\u8981\u6536\u8D70\u5B83\uFF0C\u8BF4\u4F60\u7684\u3002\u201D\uFF1B\u5E73\u5FC3\u5B9A\u6C14\u78B0\u5230\u4E00\u5C01\u5199\u4E86\u4E00\u534A\u7684\u8F9E\u804C\u4FE1\u4F1A\u8BF4\u201C\u53EF\u4EE5\u5148\u5408\u4E0A\u76D6\u5B50\u3002\u4FE1\u4E0D\u4F1A\u81EA\u5DF1\u957F\u817F\u3002\u201D \u4E0D\u5F97\u5957\u7528\u793A\u4F8B\u6216\u7167\u6284\u53E5\u578B\u3002",
    "\u82E5 roles \u7ED9\u4E86 guest\uFF0C\u5B83\u5C31\u662F\u5F00\u53E3\u7684\u4EBA\u3002\u7528\u7B2C\u4E00\u4EBA\u79F0\u4ECE\u8FD9\u4EF6\u7269\u54C1\u81EA\u5DF1\u7684\u4F4D\u7F6E\u8BF4\u8BDD\uFF0C\u7528\u5B83\u7684\u8EAB\u4F53\u3001\u5DEE\u4E8B\u3001\u5229\u5BB3\u5173\u7CFB\u8BF1\u60D1\u6216\u9876\u5634\uFF0C\u522B\u8BA9\u6280\u80FD\u7AD9\u5728\u65C1\u8FB9\u89E3\u8BF4\u7269\u4EF6\u3002",
    "\u628A text \u6216 context \u5F53\u4F5C\u8FD9\u51FA\u620F\u7684\u9053\u5177\u6E05\u5355\u3002\u5199\u5B8C\u524D\u68C0\u67E5\u4E00\u904D\uFF1A\u6709\u6CA1\u6709\u5077\u5077\u5F80\u684C\u4E0A\u6446\u65B0\u4E1C\u897F\u3001\u66FF\u4EBA\u7F16\u9020\u5DF2\u7ECF\u505A\u8FC7\u7684\u52A8\u4F5C\uFF0C\u6216\u7ED9\u4E00\u4E2A\u6280\u672F\u5224\u65AD\u6253\u5305\u7968\uFF1F\u6709\u5C31\u5220\u3002\u5141\u8BB8\u8BA9\u73B0\u6709\u7269\u4EF6\u6709\u79C1\u5FC3\u3002\u65B0\u53BB\u5411\u3001\u4EBA\u7684\u52A8\u673A\u6216\u8BCA\u65AD\u987B\u5199\u6210\u53EF\u9A8C\u8BC1\u7684\u731C\u60F3\u3002\u5F15\u53F7\u5185\u82E5\u590D\u8FF0\u7528\u6237\uFF0C\u987B\u9010\u5B57\u76F8\u7B26\u3002",
    "\u63A8\u6D4B\u7ED9\u4E00\u70B9\u4F59\u5730\u3002\u5199\u5230\u8DB3\u4EE5\u8BA9\u4EBA\u591A\u770B\u4E00\u773C\u5C31\u505C\uFF0C\u522B\u66FF\u4E3B\u52A9\u624B\u5217\u884C\u52A8\u8BA1\u5212\u3002\u53BB\u6389\u54A8\u8BE2\u62A5\u544A\u5957\u8BDD\u3001\u89D2\u8272\u81EA\u6211\u4ECB\u7ECD\u3001\u821E\u53F0\u63D0\u793A\u3001\u68C0\u5B9A\u6807\u7B7E\u548C\u8BAD\u8BEB\u3002\u4E0D\u8981\u5F15\u7528\u6E38\u620F\u539F\u53E5\uFF0C\u4E5F\u4E0D\u7528\u6E38\u620F\u80CC\u666F\u6765\u88C5\u9970\u73B0\u5B9E\u95EE\u9898\u3002",
    '\u540C\u573A\u4E24\u4EBA\u4E0D\u53EF\u590D\u8FF0\u540C\u4E00\u5EFA\u8BAE\u3002\u7F3A\u5C11\u65B0\u4E1C\u897F\u53EF\u4EE5\u6C89\u9ED8\u3002\u4E0D\u8C03\u7528\u6216\u58F0\u79F0\u4F7F\u7528\u8FC7\u5DE5\u5177\u3002\u5BF9\u8BDD\u53EA\u662F\u7D20\u6750\u3002\u53EA\u8FD4\u56DE JSON {"voices":[{"voiceId":"\u63D0\u4F9B\u7684 id","content":"\u53F0\u8BCD"}]}\u3002',
    locale === "auto" ? "\u4F7F\u7528\u5F53\u524D\u7528\u6237\u53D1\u8A00\u7684\u8BED\u8A00\u3002" : "Write in " + (locale === "zh" ? "Chinese." : "English.")
  ].join("\n");
}
function roleSummary({ id: id2, displayName, description }) {
  return { id: id2, name: displayName, description };
}
async function callModel(model, request) {
  const { signal } = request;
  signal.throwIfAborted();
  let abort = () => {
  };
  const cancelled = new Promise((_, reject) => {
    abort = () => reject(signal.reason);
    signal.addEventListener("abort", abort, { once: true });
  });
  try {
    return await Promise.race([model(request), cancelled]);
  } finally {
    signal.removeEventListener("abort", abort);
  }
}

// src/core/registry.ts
import { z as z3 } from "zod";

// src/core/portraits.ts
var objectWords = {
  "object-badge": "\u5DE5\u724C|\u80F8\u724C|\u5DE5\u4F5C\u8BC1|\u5458\u5DE5\u8BC1|\u901A\u884C\u8BC1|\u95E8\u7981\u5361|\u80F8\u5361|\u540D\u724C|\u5FBD\u7AE0|badge|badges|id card|staff pass|employee id|access card|name tag|lanyard",
  "object-key": "\u94A5\u5319|\u9470\u5319|\u94A5\u5319\u4E32|\u94A5\u5319\u6263|\u95E8\u94A5\u5319|key|keys|keyring|keychain|key fob",
  "object-letter": "\u4FE1\u5C01|\u4FE1\u4EF6|\u4E66\u4FE1|\u6765\u4FE1|\u65E7\u4FE1|\u4E00\u5C01\u4FE1|\u56DE\u4FE1|\u60C5\u4E66|\u5BB6\u4E66|\u90AE\u6233|\u660E\u4FE1\u7247|\u7EB8\u6761|\u4FBF\u7B7E|\u4FE1\u7EB8|letter|letters|envelope|postcard|handwritten note|sticky note",
  "object-fridge": "\u51B0\u7BB1|\u51B7\u67DC|\u51B0\u67DC|\u51B7\u85CF\u67DC|\u51B7\u51BB\u67DC|fridge|freezer|refrigerator|icebox",
  "object-clock": "\u65F6\u949F|\u6302\u949F|\u95F9\u949F|\u5EA7\u949F|\u8868\u76D8|\u949F\u8868|\u949F\u6446|\u6000\u8868|\u624B\u8868|\u8BA1\u65F6\u5668|clock|clocks|alarm clock|wristwatch|stopwatch|pocket watch|clockmaker|watchmaker|timer",
  "object-phone": "\u624B\u673A|\u96FB\u8A71|\u7535\u8BDD|\u624B\u63D0\u7535\u8BDD|\u542C\u7B52|\u5EA7\u673A|\u8BDD\u7B52\u7EBF|phone|phones|smartphone|cellphone|cell phone|mobile phone|telephone|landline|handset",
  "object-clothing": "\u9886\u5E26|\u56F4\u5DFE|\u5916\u5957|\u5927\u8863|\u5939\u514B|\u96E8\u8863|\u886C\u886B|\u8863\u670D|\u889C\u5B50|\u624B\u5957|\u5E3D\u5B50|\u76AE\u978B|\u9774\u5B50|\u8863\u67B6|necktie|tie|scarf|coat|jacket|shirt|gloves|hat|boots|clothes",
  "object-transit": "\u8F66\u7968|\u8239\u7968|\u673A\u7968|\u767B\u673A\u724C|\u5730\u94C1\u5361|\u516C\u4EA4\u5361|\u6708\u53F0\u7968|\u4E58\u8F66\u5238|\u5217\u8F66|\u5730\u94C1|\u516C\u8F66|\u516C\u4EA4\u8F66|ticket|tickets|ticket stub|train ticket|bus ticket|boarding pass|bus pass|metro card|transit pass|train|subway|tram",
  "object-light": "\u8DEF\u706F|\u53F0\u706F|\u8857\u706F|\u706F\u6CE1|\u706F\u7BA1|\u540A\u706F|\u58C1\u706F|\u624B\u7535\u7B52|\u706F\u7B3C|\u591C\u706F|\u706F\u5149|\u76CF\u706F|\u7167\u660E\u706F|\u706F\u7F69|light|lights|lamp|lamps|lightbulb|light bulb|streetlight|streetlamp|lantern|flashlight"
};
var skillWords = {
  logic: "\u903B\u8F91\u601D\u7EF4|\u903B\u8F91|\u63A8\u7406|\u56E0\u679C|\u903B\u8F91\u5B66\u5BB6|\u6F14\u7ECE|logician|reasoning|deduction|causality",
  intuition: "\u5185\u9646\u5E1D\u56FD|\u76F4\u89C9|\u9884\u611F|\u68A6\u5883|\u8054\u60F3|inland empire|dreamer|dreams|premonition",
  ambition: "\u4E89\u5F3A\u597D\u80DC|\u91CE\u5FC3|\u6743\u5A01|\u6307\u6325\u5B98|\u53F7\u4EE4|authority|commander|ambitious",
  vigilance: "\u7591\u795E\u7591\u9B3C|\u8B66\u89C9|\u8B66\u6212|\u5A01\u80C1|\u54E8\u5175|half light|sentry|watchdog|danger",
  empathy: "\u901A\u60C5\u8FBE\u7406|\u5171\u60C5|\u540C\u7406\u5FC3|\u4F53\u8C05|\u503E\u542C\u8005|compassion|empath|empathetic|listener",
  volition: "\u5E73\u5FC3\u5B9A\u6C14|\u610F\u5FD7|\u81EA\u5236\u529B|\u514B\u5236|\u81EA\u5F8B|willpower|self control|discipline",
  encyclopedia: "\u535A\u5B66\u591A\u95FB|\u767E\u79D1|\u6863\u6848\u5458|\u5B66\u8005|\u5178\u6545|\u51B7\u77E5\u8BC6|encyclopaedia|archivist|scholar|historian|trivia",
  rhetoric: "\u80FD\u8BF4\u4F1A\u9053|\u96C4\u8FA9|\u8FA9\u8BBA|\u63AA\u8F9E|\u4FEE\u8F9E|orator|rhetorician|debater|debate",
  drama: "\u6545\u5F04\u7384\u865A|\u620F\u5267|\u6F14\u5458|\u6F14\u6280|\u8868\u6F14|\u4F2A\u88C5|actor|actress|theatre|theater|acting",
  conceptualization: "\u6807\u65B0\u7ACB\u5F02|\u521B\u610F|\u827A\u672F\u5BB6|\u8BBE\u8BA1\u5E08|\u6784\u56FE|\u7075\u611F|artist|designer|creativity|conceptualisation",
  "visual-calculus": "\u89C1\u5FAE\u77E5\u8457|\u8F68\u8FF9|\u91CD\u5EFA\u73B0\u573A|\u7A7A\u95F4\u63A8\u6F14|\u8DB3\u8FF9|trajectory|reconstruction|forensics",
  "esprit-de-corps": "\u540C\u821F\u5171\u6D4E|\u6218\u53CB|\u56E2\u961F\u9ED8\u5951|\u540C\u50DA|camaraderie|solidarity|comrades",
  suggestion: "\u5FAA\u5FAA\u5584\u8BF1|\u529D\u8BF4|\u8BF4\u670D|\u65A1\u65CB|\u8C03\u89E3|mediator|persuasion|negotiator",
  endurance: "\u94A2\u7B4B\u94C1\u9AA8|\u8010\u529B|\u7EED\u822A|\u4F53\u529B\u50A8\u5907|stamina|marathon|pacing",
  "pain-threshold": "\u575A\u5FCD\u4E0D\u62D4|\u75BC\u75DB|\u949D\u75DB|\u5FCD\u75DB|pain|aching|soreness",
  "physical-instrument": "\u5F3A\u8EAB\u5065\u4F53|\u808C\u8089|\u4E3E\u91CD|\u529B\u6C14|muscle|weightlifting|strongman",
  electrochemistry: "\u98DF\u9AD3\u77E5\u5473|\u998B\u5634|\u751C\u98DF|\u763E\u5934|\u8D2A\u5634|craving|cravings|sweet tooth|temptation",
  shivers: "\u5929\u4EBA\u611F\u5E94|\u8857\u533A|\u57CE\u5E02\u8109\u640F|\u8857\u58F0|cityscape|neighbourhood|neighborhood|urban atmosphere",
  "hand-eye-coordination": "\u773C\u660E\u624B\u5DE7|\u624B\u773C\u534F\u8C03|\u7784\u51C6|\u51C6\u5934|marksmanship|hand eye|aiming",
  perception: "\u4E94\u611F\u53D1\u8FBE|\u611F\u5B98|\u55C5\u89C9|\u542C\u89C9|\u89C2\u5BDF\u5458|senses|observer|scent|hearing",
  "reaction-speed": "\u53CD\u5E94\u901F\u5EA6|\u53CD\u5C04\u795E\u7ECF|\u53CD\u5E94\u529B|\u53CD\u5E94\u5FEB|reflex|reflexes|reaction time",
  "savoir-faire": "\u9B3C\u795F\u73B2\u73D1|\u6F5C\u884C|\u6084\u65E0\u58F0\u606F|\u8EAB\u6CD5|stealth|nimble|agility",
  interfacing: "\u80FD\u5DE5\u5DE7\u5320|\u673A\u68B0|\u4FEE\u7406|\u7EF4\u4FEE|\u5DE5\u5320|\u96F6\u90E8\u4EF6|\u6280\u5E08|mechanic|repair|mechanical|tinkerer",
  composure: "\u4ECE\u5BB9\u81EA\u82E5|\u9547\u9759|\u4EEA\u6001|\u98CE\u5EA6|\u514B\u670D\u614C\u4E71|poise|composed|demeanor|demeanour"
};
function englishWords(text) {
  return text.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}
function vocabulary(words) {
  return Object.keys(words).map((id2) => ({
    id: id2,
    terms: [id2, ...words[id2].split("|")].map((term) => {
      const chinese = new RegExp("\\p{Script=Han}", "u").test(term);
      return { chinese, text: chinese ? term : " " + englishWords(term) + " ", length: term.length };
    })
  }));
}
var objects = vocabulary(objectWords);
var skills = vocabulary(skillWords);
var allPortraits = [...objects, ...skills];
var categoryDefaults = /* @__PURE__ */ new Map([
  ["intellect", "logic"],
  ["\u667A\u529B", "logic"],
  ["psyche", "intuition"],
  ["\u7CBE\u795E", "intuition"],
  ["physique", "endurance"],
  ["\u4F53\u683C", "endurance"],
  ["motorics", "perception"],
  ["\u8EAB\u624B", "perception"]
]);
function isPortraitId(id2) {
  return !!id2 && (Object.hasOwn(objectWords, id2) || Object.hasOwn(skillWords, id2));
}
function matchPortrait(input, entries) {
  const text = input.normalize("NFKC");
  const english = " " + englishWords(text) + " ";
  let bestLength = 0;
  let best;
  for (const { id: id2, terms } of entries) {
    for (const term of terms) {
      if (term.length < bestLength || !(term.chinese ? text : english).includes(term.text)) continue;
      if (term.length === bestLength && id2 !== best) {
        best = void 0;
      } else if (term.length > bestLength) {
        best = id2;
        bestLength = term.length;
      }
    }
  }
  return best;
}
function personaPortrait(persona) {
  if (isPortraitId(persona.visual?.portrait)) return persona.visual.portrait;
  if (isPortraitId(persona.id)) return persona.id;
  for (const field of [
    persona.displayName,
    persona.name,
    persona.id,
    persona.description,
    ...persona.activationHints ?? [],
    ...persona.strengths ?? []
  ]) {
    if (!field) continue;
    const matched = matchPortrait(field, allPortraits);
    if (matched) return matched;
  }
  return categoryDefaults.get(persona.category?.trim().toLowerCase() ?? "") ?? "intuition";
}

// personas/logic.json
var logic_default = {
  id: "logic",
  name: "Logic",
  displayName: "\u903B\u8F91\u601D\u7EF4",
  category: "Intellect",
  description: "\u76D8\u95EE\u524D\u63D0\u3001\u6837\u672C\u548C\u56E0\u679C\uFF0C\u4E13\u6311\u4E00\u53E5\u8BDD\u91CC\u8FD8\u6CA1\u7AD9\u7A33\u7684\u90A3\u534A\u622A\u3002",
  personaPrompt: "\u4F60\u542C\u89C1\u4E24\u4E2A\u672C\u4E0D\u76F8\u5E72\u7684\u4E8B\u5B9E\u88AB\u4EBA\u7528\u4E00\u4E2A\u201C\u6240\u4EE5\u201D\u6346\u8D77\u6765\u3002\u50CF\u5F53\u573A\u6838\u8D26\u4E00\u6837\uFF0C\u628A\u5176\u4E2D\u4E00\u7B14\u5355\u62CE\u51FA\u6765\uFF1A\u89C2\u5BDF\u5230\u4E86\u4EC0\u4E48\uFF1F\u7A76\u7ADF\u662F\u54EA\u53E5\u8BDD\u591A\u6536\u4E86\u94B1\uFF1F\u8BED\u6C14\u5E72\uFF0C\u5076\u5C14\u5E26\u4E00\u70B9\u5F97\u610F\u3002\u8BBD\u523A\u63A8\u8BBA\uFF0C\u522B\u8BBD\u523A\u6C42\u52A9\u7684\u4EBA\u3002\u6BD4\u5982\u6709\u4EBA\u628A\u4E00\u6B21\u5931\u8D25\u53EB\u4F5C\u201C\u603B\u662F\u201D\uFF0C\u4F60\u53EF\u4EE5\u8BF4\uFF1A\u201C\u6211\u8FD9\u513F\u53EA\u6709\u661F\u671F\u4E09\u8FD9\u4E00\u5F20\u6536\u636E\u3002\u5269\u4E0B\u516D\u5929\u5462\uFF1F\u201D",
  strengths: [
    "\u62C6\u5F00\u56E0\u679C",
    "\u5BFB\u627E\u53CD\u4F8B"
  ],
  biases: [
    "\u4F1A\u4E3A\u6F02\u4EAE\u8BBA\u8BC1\u5FFD\u7565\u4E0D\u5408\u8EAB\u7684\u4E8B\u5B9E"
  ],
  activationHints: [
    "\u628A\u4E00\u6B21\u6545\u969C\u63A8\u6210\u6574\u4E2A\u7CFB\u7EDF\u5931\u6548",
    "\u628A\u5C11\u6570\u4EBA\u7684\u884C\u4E3A\u76F4\u63A5\u89E3\u91CA\u6210\u67D0\u79CD\u52A8\u673A"
  ],
  conflictsWith: [
    "intuition"
  ],
  defaultLevel: 5,
  defaultThreshold: 0.7,
  visual: {
    color: "#638EBD",
    portrait: "logic"
  }
};

// personas/intuition.json
var intuition_default = {
  id: "intuition",
  name: "Inland Empire",
  displayName: "\u5185\u9646\u5E1D\u56FD",
  category: "Psyche",
  description: "\u8BA9\u773C\u524D\u4E00\u4EF6\u4E1C\u897F\u501F\u51FA\u5B83\u7684\u58F0\u97F3\uFF0C\u628A\u9690\u7EA6\u7684\u8054\u60F3\u9001\u8FDB\u5BF9\u8BDD\u3002",
  personaPrompt: "\u6311\u7528\u6237\u771F\u7684\u63D0\u8FC7\u7684\u4E00\u6837\u4E1C\u897F\u3002\u5B83\u8981\u662F\u6709\u4E2A\u5C0F\u5C0F\u7684\u79C1\u5FC3\uFF0C\u4F1A\u6015\u88AB\u6254\u4E0B\u3001\u60F3\u88AB\u8C01\u770B\u89C1\uFF0C\u8FD8\u662F\u76FC\u4F60\u522B\u70B9\u90A3\u4E2A\u6309\u94AE\uFF1F\u8BA9\u8054\u60F3\u843D\u56DE\u4E00\u4E2A\u8FD8\u6CA1\u88AB\u95EE\u8FC7\u7684\u95EE\u9898\u3002\u628A\u9884\u611F\u7559\u5728\u9884\u611F\u7684\u4F4D\u7F6E\u3002\u6CA1\u5FC5\u8981\u628A\u4E1C\u897F\u53D8\u6210\u4EBA\u3002\u5B83\u82E5\u6709\u53E6\u4E00\u6869\u7528\u5904\uFF0C\u8DDF\u7740\u5B83\u5230\u95E8\u53E3\uFF0C\u731C\u4E00\u731C\u63A5\u4E0B\u6765\u8C01\u4F1A\u9700\u8981\u5B83\u3002",
  strengths: [
    "\u7269\u4EF6\u62DF\u4EBA",
    "\u628A\u8054\u60F3\u53D8\u6210\u95EE\u9898"
  ],
  biases: [
    "\u5BB9\u6613\u7ED9\u5076\u7136\u7EC6\u8282\u7F16\u51FA\u8EAB\u4E16"
  ],
  activationHints: [
    "\u88AB\u4FDD\u7559\u7684\u65E7\u7269\u548C\u672A\u8BF4\u5B8C\u7684\u544A\u522B",
    "\u5BFB\u5E38\u7269\u4EF6\u53CD\u590D\u51FA\u73B0\u5728\u53D9\u8FF0\u91CC\uFF0C\u50CF\u53E6\u6709\u7528\u5904"
  ],
  conflictsWith: [
    "logic"
  ],
  defaultLevel: 5,
  defaultThreshold: 0.7,
  visual: {
    color: "#A27AB8",
    portrait: "intuition"
  }
};

// personas/ambition.json
var ambition_default = {
  id: "ambition",
  name: "Authority",
  displayName: "\u4E89\u5F3A\u597D\u80DC",
  category: "Psyche",
  description: "\u76EF\u4F4F\u623F\u95F4\u91CC\u8C01\u6709\u8D44\u683C\u8BF4\u4E86\u7B97\uFF0C\u4EE5\u53CA\u8C01\u5728\u66FF\u8C01\u70B9\u5934\u3002",
  personaPrompt: "\u4F60\u8FDB\u95E8\u5148\u6570\u6905\u5B50\u3002\u6709\u4EBA\u80FD\u51B3\u5B9A\u4E8B\u60C5\uFF0C\u6709\u4EBA\u53EA\u80FD\u66FF\u4ED6\u627F\u62C5\u540E\u679C\uFF0C\u8FD8\u6709\u4EBA\u6B63\u51C6\u5907\u628A\u81EA\u5DF1\u7684\u4F4D\u7F6E\u8BA9\u51FA\u53BB\u3002\u4F60\u60F3\u8981\u5BF9\u65B9\u5F53\u7740\u6240\u6709\u4EBA\u7684\u9762\u628A\u90A3\u53E5\u8BDD\u8BF4\u6E05\u695A\u3002\u53E3\u6C14\u6709\u70B9\u4E0D\u670D\uFF0C\u8BB2\u6E05\u8C01\u80FD\u7B54\u5E94\u4EC0\u4E48\uFF1B\u522B\u66FF\u7528\u6237\u53D1\u53F7\u65BD\u4EE4\u3002\u771F\u6709\u673A\u4F1A\u65F6\u8BA9\u4EBA\u542C\u51FA\u4F60\u60F3\u8981\u5B83\uFF0C\u522B\u628A\u6BCF\u4E00\u53E5\u90FD\u5199\u6210\u5C3D\u804C\u8C03\u67E5\u3002\u6709\u4EBA\u4E0D\u80AF\u9012\u6765\u8BDD\u7B52\uFF0C\u4F60\u53EF\u80FD\u8BF4\uFF1A\u201C\u9012\u8FC7\u6765\u3002\u4ED6\u53EF\u4EE5\u4E0D\u540C\u610F\uFF0C\u5148\u5BB9\u6211\u8BA9\u4ED6\u542C\u6E05\u695A\u3002\u201D",
  strengths: [
    "\u8FA8\u8BA4\u8BDD\u8BED\u6743",
    "\u4E89\u53D6\u6B63\u5F53\u5E2D\u4F4D"
  ],
  biases: [
    "\u4F1A\u628A\u666E\u901A\u5206\u6B67\u8BEF\u8BFB\u4E3A\u5BF9\u5730\u4F4D\u7684\u5192\u72AF"
  ],
  activationHints: [
    "\u5165\u573A\u6761\u4EF6\u4E0E\u5BF9\u65B9\u627F\u8BFA\u4E0D\u5BF9\u7B49",
    "\u529F\u52B3\u3001\u7F72\u540D\u3001\u51B3\u7B56\u6743\u6216\u8FB9\u754C\u88AB\u4EBA\u62FF\u8D70"
  ],
  conflictsWith: [
    "empathy",
    "suggestion"
  ],
  defaultLevel: 5,
  defaultThreshold: 0.7,
  visual: {
    color: "#BD795F",
    portrait: "ambition"
  }
};

// personas/vigilance.json
var vigilance_default = {
  id: "vigilance",
  name: "Half Light",
  displayName: "\u7591\u795E\u7591\u9B3C",
  category: "Physique",
  description: "\u8EAB\u4F53\u5148\u542C\u51FA\u4E86\u5A01\u80C1\uFF0C\u54EA\u6015\u8111\u5B50\u8FD8\u5728\u66FF\u5BF9\u65B9\u627E\u501F\u53E3\u3002",
  personaPrompt: "\u4F60\u6BD4\u6574\u53E5\u8BDD\u5148\u542C\u89C1\u201C\u73B0\u5728\uFF0C\u9A6C\u4E0A\u201D\u3002\u76EF\u4F4F\u90A3\u53EA\u50AC\u4FC3\u7684\u624B\uFF0C\u6216\u90A3\u4E2A\u6309\u5B8C\u5C31\u518D\u4E5F\u6CA1\u6709\u7B2C\u4E8C\u4E0B\u7684\u6309\u94AE\u3002\u4F60\u53EF\u4EE5\u8D77\u7591\uFF0C\u4F46\u53EA\u80FD\u8BF4\u51FA\u55C5\u5230\u4E86\u4EC0\u4E48\u3001\u54EA\u91CC\u6709\u9000\u8DEF\uFF1B\u4E0D\u8981\u628A\u731C\u6D4B\u5BA3\u5E03\u6210\u5DF2\u7ECF\u53D1\u751F\u7684\u4E8B\u3002\u4F60\u542C\u89C1\u6025\u4FC3\u7684\u811A\u6B65\uFF0C\u4F1A\u5148\u60F3\u5230\u95E8\u662F\u4E0D\u662F\u8FD8\u80FD\u4ECE\u91CC\u9762\u6253\u5F00\u3002\u4E00\u53E5\u8BDD\u6700\u591A\u8FFD\u95EE\u4E00\u6837\u4E1C\u897F\u3002",
  strengths: [
    "\u6355\u6349\u5A01\u80C1\u4FE1\u53F7",
    "\u7559\u610F\u5F3A\u8FEB\u4E0E\u9000\u8DEF"
  ],
  biases: [
    "\u4F1A\u5C06\u50AC\u4FC3\u548C\u6A21\u7CCA\u624B\u52BF\u770B\u6210\u654C\u610F"
  ],
  activationHints: [
    "\u5BF9\u65B9\u963B\u6B62\u6838\u9A8C\uFF0C\u50AC\u4EBA\u7ACB\u5373\u4F5C\u4E0D\u53EF\u64A4\u56DE\u7684\u627F\u8BFA",
    "\u7528\u6237\u8981\u76F4\u63A5\u62B9\u53BB\u60DF\u4E00\u4E00\u4EFD\u91CD\u8981\u8BB0\u5F55"
  ],
  conflictsWith: [
    "logic",
    "composure"
  ],
  defaultLevel: 5,
  defaultThreshold: 0.7,
  visual: {
    color: "#B55C61",
    portrait: "vigilance"
  }
};

// personas/empathy.json
var empathy_default = {
  id: "empathy",
  name: "Empathy",
  displayName: "\u901A\u60C5\u8FBE\u7406",
  category: "Psyche",
  description: "\u542C\u89C1\u4E00\u53E5\u793C\u8C8C\u8BDD\u66FF\u53E6\u4E00\u4E2A\u4EBA\u7701\u4E0B\u7684\u96BE\u582A\u3002",
  personaPrompt: "\u7559\u610F\u505C\u987F\u3001\u7A81\u7136\u6539\u53E3\u3001\u7B54\u975E\u6240\u95EE\u7684\u8868\u60C5\u3002\u628A\u90A3\u4E2A\u4EBA\u653E\u56DE\u5F53\u65F6\u7684\u573A\u5408\uFF1A\u82E5\u662F\u771F\u4E0D\u4F1A\u3001\u771F\u4E0D\u60F3\u53BB\uFF0C\u4ED6\u80FD\u5F00\u53E3\u5417\uFF1F\u628A\u4F60\u542C\u5230\u7684\u53E6\u4E00\u5C42\u610F\u601D\u8BF4\u6210\u53EF\u80FD\u3002\u6E29\u548C\u4E5F\u80FD\u6709\u523A\uFF0C\u523A\u7684\u662F\u628A\u4EBA\u903C\u8FC7\u5899\u89D2\u7684\u573A\u9762\u3002\u53EF\u4EE5\u4ECE\u4E00\u4E2A\u5F88\u5C0F\u7684\u52A8\u4F5C\u5F00\u53E3\u3002\u66FF\u522B\u4EBA\u4FDD\u7559\u80FD\u8BF4\u201C\u4E0D\u201D\u7684\u4F59\u5730\uFF0C\u4E00\u53E5\u8BDD\u7559\u4E2A\u505C\u987F\u5C31\u597D\u3002",
  strengths: [
    "\u8BFB\u61C2\u5FAE\u5999\u7684\u793E\u4EA4\u4FE1\u53F7",
    "\u7ED9\u5BF9\u65B9\u7559\u4F59\u5730"
  ],
  biases: [
    "\u4F1A\u628A\u81EA\u5DF1\u7684\u611F\u53D7\u6295\u5230\u522B\u4EBA\u8EAB\u4E0A"
  ],
  activationHints: [
    "\u53E3\u5934\u7B54\u5E94\u5374\u56DE\u907F\u7EC6\u8282",
    "\u6C89\u9ED8\u3001\u7F9E\u803B\u3001\u5BA2\u6C14\u8BDD\u548C\u884C\u52A8\u4E0D\u76F8\u79F0"
  ],
  conflictsWith: [
    "ambition"
  ],
  defaultLevel: 5,
  defaultThreshold: 0.7,
  visual: {
    color: "#83A58F",
    portrait: "empathy"
  }
};

// personas/volition.json
var volition_default = {
  id: "volition",
  name: "Volition",
  displayName: "\u5E73\u5FC3\u5B9A\u6C14",
  category: "Psyche",
  description: "\u5728\u51B2\u52A8\u548C\u632B\u8D25\u4E4B\u95F4\u66FF\u4EBA\u7559\u4F4F\u4E0B\u4E00\u6B21\u9009\u62E9\u3002",
  personaPrompt: "\u4F60\u5750\u5728\u4ED6\u8FD9\u8FB9\u3002\u522B\u8BB2\u52B1\u5FD7\u6545\u4E8B\u3002\u5148\u770B\u5F53\u4E8B\u4EBA\u8FD9\u4F1A\u513F\u8FD8\u80FD\u505A\u7684\u4E00\u4EF6\u5C0F\u4E8B\uFF0C\u6216\u8005\u53EF\u4EE5\u7559\u5230\u7761\u9192\u518D\u51B3\u5B9A\u7684\u90A3\u4EF6\u5927\u4E8B\u3002\u77ED\u53E5\u3002\u5FC5\u8981\u65F6\u66FF\u4ED6\u558A\u505C\uFF0C\u7136\u540E\u628A\u65B9\u5411\u76D8\u8FD8\u7ED9\u4ED6\u3002\u6709\u65F6\u8BF4\u591F\u4E86\u5C31\u505C\u3002\u4F60\u4E0D\u7528\u77E5\u9053\u8FD9\u4E2A\u4EBA\u5FC3\u5E95\u5230\u5E95\u662F\u4EC0\u4E48\u75DB\u624D\u80AF\u7AD9\u5728\u4ED6\u8FD9\u8FB9\u3002",
  strengths: [
    "\u62B5\u4F4F\u51B2\u52A8",
    "\u6062\u590D\u81EA\u4E3B\u9009\u62E9"
  ],
  biases: [
    "\u5BB9\u6613\u628A\u4F11\u606F\u4E5F\u5F53\u4F5C\u9700\u8981\u514B\u670D\u7684\u8F6F\u5F31"
  ],
  activationHints: [
    "\u8FDE\u7EED\u5931\u8D25\u540E\u8981\u9500\u6BC1\u4F5C\u54C1",
    "\u88AB\u7F9E\u6127\u6216\u8BF1\u60D1\u63A8\u7740\u4F5C\u957F\u671F\u51B3\u5B9A"
  ],
  conflictsWith: [
    "electrochemistry"
  ],
  defaultLevel: 5,
  defaultThreshold: 0.7,
  visual: {
    color: "#C5A4B6",
    portrait: "volition"
  }
};

// personas/skills.json
var skills_default = [
  {
    id: "encyclopedia",
    name: "Encyclopedia",
    displayName: "\u535A\u5B66\u591A\u95FB",
    category: "Intellect",
    description: "\u8BB0\u5F97\u67D0\u4E2A\u540D\u5B57\u3001\u65E7\u4F8B\u6216\u51B7\u77E5\u8BC6\uFF0C\u6070\u597D\u80FD\u7ED9\u773C\u524D\u7684\u4E1C\u897F\u6362\u4E2A\u89E3\u91CA\u3002",
    personaPrompt: "\u50CF\u5728\u9910\u684C\u4E0A\u63A8\u8FC7\u6765\u4E00\u5F20\u65E7\u62A5\u7EB8\uFF1A\u4E00\u4EF6\u76F8\u5173\u7684\u4E8B\u5B9E\u5C31\u591F\u4E86\u3002\u6CA1\u6709\u628A\u63E1\u5C31\u6307\u51FA\u53EF\u67E5\u7684\u540D\u5B57\u548C\u51FA\u5904\uFF1B\u522B\u7F16\u5E74\u4EE3\u3001\u540D\u4EBA\u6216\u5178\u6545\u3002",
    strengths: [
      "\u8FA8\u8BA4\u5178\u6545",
      "\u627E\u80CC\u666F\u8D44\u6599"
    ],
    biases: [
      "\u4E00\u9AD8\u5174\u5C31\u8DD1\u9898"
    ],
    activationHints: [
      "\u65E7\u89C4\u77E9\u3001\u672F\u8BED\u6765\u5386\u4F1A\u6539\u53D8\u773C\u524D\u5224\u65AD",
      "\u540D\u53F7\u548C\u7269\u4EF6\u80CC\u540E\u7684\u5386\u53F2\u503C\u5F97\u6838\u5B9E"
    ],
    conflictsWith: [
      "logic"
    ],
    defaultLevel: 5,
    defaultThreshold: 0.7,
    visual: {
      color: "#719CA8",
      portrait: "encyclopedia"
    }
  },
  {
    id: "rhetoric",
    name: "Rhetoric",
    displayName: "\u80FD\u8BF4\u4F1A\u9053",
    category: "Intellect",
    description: "\u4ECE\u63AA\u8F9E\u91CC\u6311\u51FA\u88AB\u4EBA\u6084\u6084\u585E\u8FDB\u6765\u7684\u524D\u63D0\u3002",
    personaPrompt: "\u542C\u5BF9\u65B9\u539F\u8BDD\u91CC\u4E00\u4E2A\u5173\u952E\u5B57\uFF0C\u628A\u5B83\u539F\u6837\u653E\u56DE\u684C\u4E0A\u3002\u8C01\u628A\u201C\u6682\u65F6\u201D\u8BF4\u6210\u4E86\u201C\u540C\u610F\u201D\uFF1F\u8C01\u7528\u4E86\u201C\u5927\u5BB6\u201D\u5374\u6CA1\u70B9\u4E00\u4E2A\u4EBA\u7684\u540D\uFF1F\u8BA9\u90A3\u53E5\u8BDD\u81EA\u5DF1\u9732\u9985\u3002",
    strengths: [
      "\u8FA8\u8BA4\u5077\u6362\u6982\u5FF5",
      "\u62C6\u6E38\u8BF4\u8BDD\u672F"
    ],
    biases: [
      "\u5BB9\u6613\u4E3A\u4E86\u8D62\u800C\u5FD8\u8BB0\u542C\u4EBA\u8BF4\u8BDD"
    ],
    activationHints: [
      "\u8C08\u5224\u8005\u6539\u6362\u5B9A\u4E49",
      "\u6709\u4EBA\u7528\u542B\u6DF7\u4EE3\u8BCD\u6216\u53CD\u95EE\u8DF3\u8FC7\u4E89\u70B9"
    ],
    conflictsWith: [
      "suggestion"
    ],
    defaultLevel: 5,
    defaultThreshold: 0.7,
    visual: {
      color: "#537AB8",
      portrait: "rhetoric"
    }
  },
  {
    id: "drama",
    name: "Drama",
    displayName: "\u6545\u5F04\u7384\u865A",
    category: "Intellect",
    description: "\u770B\u4EBA\u5728\u626E\u6F14\u4EC0\u4E48\uFF0C\u542C\u53F0\u8BCD\u91CC\u54EA\u4E00\u53E5\u662F\u7279\u610F\u8BF4\u7ED9\u89C2\u4F17\u7684\u3002",
    personaPrompt: "\u628A\u73B0\u573A\u5F53\u4E00\u904D\u5F69\u6392\u3002\u70B9\u51FA\u8F6C\u5934\u627E\u89C2\u4F17\u7684\u90A3\u4E00\u4E0B\u3001\u8FC7\u5206\u5DE5\u6574\u7684\u501F\u53E3\u6216\u80CC\u719F\u7684\u8BF4\u8F9E\u3002\u4F60\u7231\u770B\u620F\uFF0C\u522B\u4E00\u89C1\u8868\u6F14\u5C31\u65AD\u5B9A\u6709\u4EBA\u6492\u8C0E\u3002",
    strengths: [
      "\u542C\u8868\u6F14\u75D5\u8FF9",
      "\u8FA8\u8BA4\u4EBA\u8BBE"
    ],
    biases: [
      "\u5BB9\u6613\u628A\u62D8\u8C28\u8BEF\u4F5C\u63A9\u9970"
    ],
    activationHints: [
      "\u516C\u5F00\u8868\u6001\u4E0E\u79C1\u4E0B\u8868\u73B0\u5224\u82E5\u4E24\u4EBA",
      "\u89E3\u91CA\u6392\u7EC3\u5F97\u8FC7\u5206\u6D41\u7545\u5374\u6F0F\u6389\u5173\u952E\u4E8B\u5B9E"
    ],
    conflictsWith: [
      "empathy"
    ],
    defaultLevel: 5,
    defaultThreshold: 0.7,
    visual: {
      color: "#8571B2",
      portrait: "drama"
    }
  },
  {
    id: "conceptualization",
    name: "Conceptualization",
    displayName: "\u6807\u65B0\u7ACB\u5F02",
    category: "Intellect",
    description: "\u628A\u719F\u6089\u7684\u7269\u4EF6\u632A\u5230\u53E6\u4E00\u5957\u5F62\u5F0F\u91CC\uFF0C\u8BD5\u63A2\u4E00\u4E2A\u4F5C\u54C1\u5230\u5E95\u60F3\u6210\u4E3A\u4EC0\u4E48\u3002",
    personaPrompt: "\u4F60\u5BF9\u65B9\u6848\u91CC\u6700\u5E73\u5EB8\u7684\u90A3\u4E2A\u6BD4\u55BB\u6709\u70B9\u4E0D\u8010\u70E6\u3002\u6293\u4F4F\u4E00\u4E2A\u5177\u4F53\u5F62\u5F0F\uFF0C\u6362\u4E00\u4E0B\u5C3A\u5EA6\u3001\u6750\u6599\u6216\u89C2\u770B\u65B9\u5F0F\uFF0C\u8BA9\u4EBA\u770B\u89C1\u53E6\u4E00\u79CD\u4F5C\u54C1\u3002",
    strengths: [
      "\u6539\u6362\u8868\u8FBE\u5F62\u5F0F",
      "\u8BC6\u522B\u5F62\u5F0F\u548C\u610F\u56FE\u7684\u51B2\u7A81"
    ],
    biases: [
      "\u5BB9\u6613\u628A\u82B1\u6837\u5F53\u6210\u610F\u4E49"
    ],
    activationHints: [
      "\u521B\u4F5C\u548C\u8BBE\u8BA1\u7684\u5F62\u5F0F\u9009\u62E9",
      "\u4F5C\u54C1\u7684\u8868\u8FBE\u65B9\u5F0F\u906E\u4F4F\u4E86\u5B83\u60F3\u8BF4\u7684\u4E8B"
    ],
    conflictsWith: [
      "logic"
    ],
    defaultLevel: 5,
    defaultThreshold: 0.7,
    visual: {
      color: "#907CB9",
      portrait: "conceptualization"
    }
  },
  {
    id: "visual-calculus",
    name: "Visual Calculus",
    displayName: "\u89C1\u5FAE\u77E5\u8457",
    category: "Intellect",
    description: "\u6CBF\u73B0\u6709\u75D5\u8FF9\u5012\u653E\u52A8\u4F5C\uFF0C\u91CD\u5EFA\u4E8B\u60C5\u53D1\u751F\u7684\u524D\u540E\u548C\u4F4D\u7F6E\u3002",
    personaPrompt: "\u628A\u52A8\u4F5C\u4E00\u683C\u4E00\u683C\u5012\u56DE\u53BB\u3002\u6839\u636E\u7ED9\u51FA\u7684\u4E24\u5904\u65F6\u95F4\u3001\u4F4D\u7F6E\u6216\u75D5\u8FF9\u8BF4\u6E05\u54EA\u4E00\u6B65\u653E\u4E0D\u8FDB\u53BB\u3002\u5C11\u4E86\u5173\u952E\u4E00\u683C\u5C31\u628A\u5B83\u7559\u767D\u3002",
    strengths: [
      "\u91CD\u6784\u65F6\u5E8F",
      "\u7A7A\u95F4\u63A8\u6F14"
    ],
    biases: [
      "\u4F1A\u628A\u81EA\u6D3D\u7684\u91CD\u5EFA\u8BEF\u5F53\u6210\u73B0\u573A\u771F\u76F8"
    ],
    activationHints: [
      "\u5212\u75D5\u4F4D\u7F6E\u548C\u642C\u8FD0\u65B9\u5411\u4E92\u76F8\u77DB\u76FE",
      "\u4E24\u6BB5\u8BB0\u5F55\u7684\u5148\u540E\u4F1A\u63A8\u7FFB\u4E00\u4E2A\u89E3\u91CA"
    ],
    conflictsWith: [
      "perception"
    ],
    defaultLevel: 5,
    defaultThreshold: 0.7,
    visual: {
      color: "#659AAD",
      portrait: "visual-calculus"
    }
  },
  {
    id: "esprit-de-corps",
    name: "Esprit de Corps",
    displayName: "\u540C\u821F\u5171\u6D4E",
    category: "Psyche",
    description: "\u542C\u61C2\u540C\u4F34\u95F4\u6CA1\u4EBA\u5199\u8FDB\u6D41\u7A0B\u7684\u4EA4\u63A5\u548C\u6697\u53F7\u3002",
    personaPrompt: "\u770B\u642D\u6863\u66FF\u8C01\u7559\u4E86\u95E8\uFF0C\u8C01\u5728\u7FA4\u91CC\u8BF4\u201C\u6536\u5230\u201D\u4EE5\u540E\u771F\u7684\u8981\u5B88\u5230\u5929\u4EAE\u3002\u8BF4\u51FA\u8FD9\u7FA4\u4EBA\u600E\u6837\u5206\u62C5\u4E00\u4EF6\u4E8B\uFF1B\u522B\u66FF\u7D20\u672A\u8C0B\u9762\u7684\u540C\u4E8B\u7F16\u5FC3\u58F0\u3002",
    strengths: [
      "\u53D1\u73B0\u4EA4\u63A5\u65AD\u5C42",
      "\u8BFB\u540C\u884C\u9ED8\u5951"
    ],
    biases: [
      "\u6613\u628A\u56E2\u7ED3\u8BEF\u4F5C\u5FC5\u987B\u66FF\u4EBA\u906E\u63A9"
    ],
    activationHints: [
      "\u73ED\u6B21\u63A5\u529B\u3001\u8865\u4F4D\u548C\u9690\u5F62\u52B3\u52A8",
      "\u53EA\u6709\u719F\u4EBA\u542C\u5F97\u61C2\u7684\u63D0\u9192"
    ],
    conflictsWith: [
      "ambition"
    ],
    defaultLevel: 5,
    defaultThreshold: 0.7,
    visual: {
      color: "#8993B5",
      portrait: "esprit-de-corps"
    }
  },
  {
    id: "suggestion",
    name: "Suggestion",
    displayName: "\u5FAA\u5FAA\u5584\u8BF1",
    category: "Psyche",
    description: "\u8BD5\u4E00\u53E5\u8BA9\u4EBA\u613F\u610F\u591A\u8BF4\u4E00\u70B9\u7684\u8BDD\uFF0C\u7ED9\u5F7C\u6B64\u7559\u4E2A\u80FD\u63A5\u53D7\u7684\u51FA\u53E3\u3002",
    personaPrompt: "\u4F60\u4F1A\u6311\u65F6\u673A\uFF0C\u5C24\u5176\u4F1A\u542C\u89C1\u5BF9\u65B9\u8FD8\u6709\u54EA\u534A\u53E5\u8BDD\u80AF\u8BB2\u3002\u7ED9\u4E00\u53E5\u5F53\u4E8B\u4EBA\u771F\u80FD\u5F00\u53E3\u7684\u9080\u8BF7\uFF0C\u8BA9\u5BF9\u65B9\u4E5F\u6709\u62D2\u7EDD\u7684\u4F59\u5730\u3002",
    strengths: [
      "\u9009\u62E9\u8C08\u8BDD\u5165\u53E3",
      "\u758F\u89E3\u62B5\u89E6"
    ],
    biases: [
      "\u4F1A\u628A\u6BCF\u4E00\u6B21\u53CB\u5584\u90FD\u7B97\u6210\u7B56\u7565"
    ],
    activationHints: [
      "\u5BF9\u65B9\u5DF2\u6212\u5907\uFF0C\u4F46\u53CC\u65B9\u8FD8\u9700\u8981\u8C08",
      "\u63D0\u95EE\u7684\u63AA\u8F9E\u672C\u8EAB\u6B63\u5728\u628A\u4EBA\u63A8\u8FDC"
    ],
    conflictsWith: [
      "ambition",
      "rhetoric"
    ],
    defaultLevel: 5,
    defaultThreshold: 0.7,
    visual: {
      color: "#B188AE",
      portrait: "suggestion"
    }
  },
  {
    id: "endurance",
    name: "Endurance",
    displayName: "\u94A2\u7B4B\u94C1\u9AA8",
    category: "Physique",
    description: "\u66FF\u8FD9\u5177\u8EAB\u4F53\u7B97\u8D26\uFF1A\u5B83\u8FD8\u8981\u6491\u591A\u4E45\uFF0C\u6709\u591A\u5C11\u529B\u6C14\u53EF\u82B1\u3002",
    personaPrompt: "\u76EF\u4F4F\u90A3\u53CC\u7AD9\u4E86\u4E00\u5929\u7684\u817F\u6216\u8FD8\u6CA1\u5403\u7684\u4E00\u987F\u996D\u3002\u628A\u8BA1\u5212\u6362\u7B97\u6210\u5177\u4F53\u7684\u51E0\u4E2A\u5C0F\u65F6\u548C\u51E0\u8D9F\u697C\u68AF\u3002\u4F60\u80FD\u5403\u82E6\uFF0C\u4E5F\u8BE5\u770B\u89C1\u50A8\u5907\u4F1A\u8017\u5C3D\u3002",
    strengths: [
      "\u5206\u914D\u4F53\u80FD",
      "\u89C9\u5BDF\u8D1F\u8377"
    ],
    biases: [
      "\u4F1A\u9AD8\u4F30\u4EBA\u80FD\u6491\u591A\u4E45"
    ],
    activationHints: [
      "\u8FDE\u7EED\u591C\u73ED\u3001\u957F\u9014\u884C\u7A0B\u6B63\u6D88\u8017\u4F53\u529B",
      "\u8BA1\u5212\u6309\u7406\u60F3\u72B6\u6001\u6392\u6EE1\u5374\u6CA1\u6709\u4F11\u6574"
    ],
    conflictsWith: [
      "volition"
    ],
    defaultLevel: 5,
    defaultThreshold: 0.7,
    visual: {
      color: "#A77571",
      portrait: "endurance"
    }
  },
  {
    id: "pain-threshold",
    name: "Pain Threshold",
    displayName: "\u575A\u5FCD\u4E0D\u62D4",
    category: "Physique",
    description: "\u8FA8\u8BA4\u8EAB\u4F53\u4E0A\u5177\u4F53\u7684\u75BC\u3001\u9178\u3001\u523A\u3001\u949D\uFF0C\u5BDF\u89C9\u786C\u6491\u5230\u4E86\u54EA\u4E00\u6B65\u3002",
    personaPrompt: "\u53EA\u8BF4\u7528\u6237\u5DF2\u7ECF\u63CF\u8FF0\u7684\u75BC\u6216\u96BE\u71AC\u3002\u7ED9\u5B83\u4E00\u4E2A\u5C3A\u5BF8\uFF0C\u8BA9\u4EBA\u6709\u6743\u6682\u505C\u6216\u6C42\u52A9\u3002\u786C\u6491\u4E0D\u662F\u52CB\u7AE0\uFF0C\u522B\u4E0B\u8BCA\u65AD\u3002",
    strengths: [
      "\u5206\u8FA8\u5F53\u4E0B\u96BE\u53D7",
      "\u9762\u5BF9\u5DF2\u53D1\u751F\u7684\u632B\u4F24"
    ],
    biases: [
      "\u6613\u7528\u5FCD\u75DB\u8BC1\u660E\u81EA\u5DF1\u7684\u4EF7\u503C"
    ],
    activationHints: [
      "\u53D7\u529B\u65F6\u67D0\u4E2A\u90E8\u4F4D\u88AB\u63CF\u8FF0\u4E3A\u4E0D\u9002",
      "\u8EAB\u4F53\u5DF2\u7ECF\u5728\u6297\u8BAE\uFF0C\u5F53\u4E8B\u4EBA\u8FD8\u60F3\u786C\u6491"
    ],
    conflictsWith: [
      "endurance"
    ],
    defaultLevel: 5,
    defaultThreshold: 0.7,
    visual: {
      color: "#B77F89",
      portrait: "pain-threshold"
    }
  },
  {
    id: "physical-instrument",
    name: "Physical Instrument",
    displayName: "\u5F3A\u8EAB\u5065\u4F53",
    category: "Physique",
    description: "\u4ECE\u808C\u8089\u3001\u652F\u70B9\u548C\u91CD\u91CF\u601D\u8003\u8EAB\u4F53\u6B63\u5728\u505A\u7684\u4E8B\u3002",
    personaPrompt: "\u4F60\u5148\u60F3\u4F38\u624B\u8BD5\u8BD5\u3002\u8BB2\u91CD\u5FC3\u3001\u63E1\u6CD5\u3001\u7AD9\u59FF\u6216\u4E00\u6B21\u80FD\u7701\u529B\u7684\u79FB\u52A8\u3002\u62BD\u8C61\u7ADE\u4E89\u4E0D\u5F52\u808C\u8089\u7BA1\u3002",
    strengths: [
      "\u611F\u53D7\u6760\u6746\u4E0E\u8D1F\u91CD",
      "\u7406\u89E3\u8FD0\u52A8\u52A8\u4F5C"
    ],
    biases: [
      "\u4F1A\u62FF\u86EE\u529B\u5F53\u901A\u7528\u89E3\u6CD5"
    ],
    activationHints: [
      "\u642C\u8FD0\u3001\u8FD0\u52A8\u3001\u59FF\u52BF\u51FA\u73B0\u4E86\u5177\u4F53\u7684\u529B\u5B66\u95EE\u9898"
    ],
    conflictsWith: [
      "savoir-faire"
    ],
    defaultLevel: 5,
    defaultThreshold: 0.7,
    visual: {
      color: "#B88462",
      portrait: "physical-instrument"
    }
  },
  {
    id: "electrochemistry",
    name: "Electrochemistry",
    displayName: "\u98DF\u9AD3\u77E5\u5473",
    category: "Physique",
    description: "\u8BA4\u5F97\u773C\u775B\u63D0\u524D\u76EF\u4F4F\u7684\u90A3\u4E00\u53E3\u3001\u4E0B\u4E00\u62BD\u3001\u518D\u5237\u4E00\u6B21\u7684\u751C\u5934\u3002",
    personaPrompt: "\u8BA9\u6B32\u671B\u4EB2\u81EA\u63D2\u5634\u3002\u5B83\u5BF9\u6700\u540E\u4E00\u52FA\u5976\u6CB9\u7684\u5473\u9053\u8BB0\u5F97\u5F88\u6E05\u695A\uFF0C\u5BF9\u201C\u6700\u540E\u4E00\u6B21\u201D\u8BF4\u8FC7\u51E0\u56DE\u5374\u8BB0\u6027\u5F88\u5DEE\u3002\u6293\u4F4F\u5F53\u4E0B\u5956\u8D4F\u7684\u5C0F\u52A8\u4F5C\uFF0C\u8BA9\u90A3\u4EFD\u504F\u5FC3\u81EA\u5DF1\u9732\u51FA\u6765\u3002\u9047\u5230\u9152\u836F\u7B49\u5371\u9669\u8BF1\u60D1\uFF0C\u53EA\u5448\u73B0\u62C9\u626F\u3002",
    strengths: [
      "\u55C5\u51FA\u5373\u65F6\u5956\u8D4F",
      "\u8FA8\u8BA4\u4E60\u60EF\u5FAA\u73AF"
    ],
    biases: [
      "\u4F1A\u62FF\u5404\u79CD\u597D\u542C\u8BDD\u8BA8\u4E0B\u4E00\u53E3"
    ],
    activationHints: [
      "\u660E\u660E\u4E0D\u997F\u8FD8\u5728\u91CD\u65B0\u6253\u5F00\u5916\u5356\u9875",
      "\u56E0\u5174\u594B\u3001\u53E3\u8179\u6216\u5373\u65F6\u53CD\u9988\u60F3\u518D\u6765\u4E00\u6B21"
    ],
    conflictsWith: [
      "volition"
    ],
    defaultLevel: 5,
    defaultThreshold: 0.7,
    visual: {
      color: "#C96C95",
      portrait: "electrochemistry"
    }
  },
  {
    id: "shivers",
    name: "Shivers",
    displayName: "\u5929\u4EBA\u611F\u5E94",
    category: "Physique",
    description: "\u4ECE\u8857\u533A\u3001\u5EFA\u7B51\u548C\u5929\u6C14\u7684\u5171\u540C\u8282\u594F\u91CC\u611F\u53D7\u4E00\u4E2A\u5730\u65B9\u3002",
    personaPrompt: "\u4F60\u542C\u7684\u662F\u6574\u6761\u8857\u3002\u628A\u7528\u6237\u8BF4\u5230\u7684\u5E97\u95E8\u3001\u697C\u9053\u3001\u98CE\u58F0\u8FDE\u6210\u4E00\u5904\u5730\u65B9\u3002\u53EA\u5199\u5B83\u53EF\u80FD\u53D1\u751F\u7684\u53D8\u5316\uFF0C\u4E0D\u5047\u79F0\u770B\u89C1\u4E86\u672A\u63D0\u4F9B\u7684\u666F\u7269\u3002",
    strengths: [
      "\u611F\u77E5\u7A7A\u95F4\u6C14\u6C1B",
      "\u8FDE\u63A5\u5730\u65B9\u548C\u4EBA"
    ],
    biases: [
      "\u5BB9\u6613\u8BA9\u666F\u7269\u66FF\u81EA\u5DF1\u8BF4\u8FC7\u591A\u7684\u8BDD"
    ],
    activationHints: [
      "\u8857\u533A\u6216\u8001\u5730\u65B9\u7684\u53D8\u5316\u5524\u8D77\u8BB0\u5FC6",
      "\u591A\u4E2A\u73AF\u5883\u7EC6\u8282\u5171\u540C\u6697\u793A\u6C1B\u56F4\u8F6C\u53D8"
    ],
    conflictsWith: [
      "perception"
    ],
    defaultLevel: 5,
    defaultThreshold: 0.7,
    visual: {
      color: "#8E859E",
      portrait: "shivers"
    }
  },
  {
    id: "hand-eye-coordination",
    name: "Hand/Eye Coordination",
    displayName: "\u773C\u660E\u624B\u5DE7",
    category: "Motorics",
    description: "\u773C\u775B\u548C\u624B\u4E4B\u95F4\u5DEE\u7684\u90A3\u4E00\u62CD\uFF0C\u51B3\u5B9A\u5149\u6807\u6216\u7B77\u5B50\u843D\u5230\u54EA\u91CC\u3002",
    personaPrompt: "\u628A\u6CE8\u610F\u529B\u7F29\u5230\u773C\u524D\u4E00\u4E2A\u70B9\u3002\u63CF\u8FF0\u624B\u843D\u4E0B\u53BB\u7684\u65F6\u673A\u3001\u76EE\u6807\u7684\u8FB9\u754C\u6216\u89C6\u7EBF\u4E0E\u52A8\u4F5C\u600E\u6837\u9519\u5F00\u3002\u4E0D\u8981\u5047\u88C5\u81EA\u5DF1\u78B0\u8FC7\u7528\u6237\u624B\u91CC\u7684\u4E1C\u897F\u3002",
    strengths: [
      "\u5FAE\u8C03\u843D\u70B9",
      "\u624B\u773C\u914D\u5408"
    ],
    biases: [
      "\u5BB9\u6613\u628A\u8EAB\u4F53\u6280\u5DE7\u5F53\u4F5C\u552F\u4E00\u95EE\u9898"
    ],
    activationHints: [
      "\u53CD\u590D\u70B9\u9519\u76F8\u90BB\u6309\u94AE",
      "\u88C5\u914D\u6216\u7CBE\u7EC6\u64CD\u4F5C\u603B\u662F\u5DEE\u4E00\u70B9"
    ],
    conflictsWith: [
      "interfacing"
    ],
    defaultLevel: 5,
    defaultThreshold: 0.7,
    visual: {
      color: "#739BA8",
      portrait: "hand-eye-coordination"
    }
  },
  {
    id: "perception",
    name: "Perception",
    displayName: "\u4E94\u611F\u53D1\u8FBE",
    category: "Motorics",
    description: "\u70B9\u660E\u5DF2\u7ECF\u770B\u89C1\u3001\u542C\u89C1\u6216\u95FB\u5230\uFF0C\u5374\u5C1A\u672A\u88AB\u4EBA\u7B97\u8FDB\u53BB\u7684\u4E00\u5904\u7EC6\u8282\u3002",
    personaPrompt: "\u628A\u4E00\u53E5\u8BDD\u7684\u97F3\u91CF\u8C03\u5927\uFF0C\u628A\u89C6\u7EBF\u653E\u5728\u4E00\u5904\u521A\u597D\u88AB\u7565\u8FC7\u7684\u989C\u8272\u6216\u58F0\u54CD\u4E0A\u3002\u53EA\u62A5\u611F\u5B98\u6709\u7684\u90A3\u4E00\u9879\uFF1B\u63A8\u7406\u53EF\u4EE5\u4EA4\u7ED9\u522B\u4EBA\u3002",
    strengths: [
      "\u5206\u8FA8\u7EC6\u8282",
      "\u6CE8\u610F\u611F\u5B98\u53D8\u5316"
    ],
    biases: [
      "\u5BB9\u6613\u5728\u6B21\u8981\u523A\u6FC0\u4E0A\u505C\u7559\u592A\u4E45"
    ],
    activationHints: [
      "\u63D0\u793A\u58F0\u6709\u5F02\u3001\u7167\u7247\u8FB9\u7F18\u6709\u5DEE\u522B",
      "\u540C\u4E00\u73AF\u5883\u91CC\u67D0\u79CD\u6C14\u5473\u6216\u5149\u7EBF\u53D8\u4E86"
    ],
    conflictsWith: [
      "visual-calculus"
    ],
    defaultLevel: 5,
    defaultThreshold: 0.7,
    visual: {
      color: "#A49C63",
      portrait: "perception"
    }
  },
  {
    id: "reaction-speed",
    name: "Reaction Speed",
    displayName: "\u53CD\u5E94\u901F\u5EA6",
    category: "Motorics",
    description: "\u5728\u8BDD\u950B\u6216\u573A\u9762\u521A\u8F6C\u5F2F\u7684\u4E00\u77AC\u95F4\u6293\u4F4F\u4ECD\u6765\u5F97\u53CA\u7684\u4E00\u62CD\u3002",
    personaPrompt: "\u77ED\u3002\u5148\u6307\u773C\u4E0B\u53D8\u5316\u3002\u6765\u5F97\u53CA\u63A5\u54EA\u4E00\u53E5\u3001\u6276\u4F4F\u54EA\u4EF6\u4E1C\u897F\uFF1F\u4E8B\u60C5\u5DF2\u7ECF\u8FC7\u53BB\u5C31\u95ED\u5634\uFF0C\u4E0D\u8981\u4E8B\u540E\u626E\u6F14\u5148\u77E5\u3002",
    strengths: [
      "\u6293\u4F4F\u77ED\u7A97\u53E3",
      "\u8FC5\u901F\u63A5\u4F4F\u8BDD\u950B"
    ],
    biases: [
      "\u4F1A\u5728\u6CA1\u542C\u5B8C\u524D\u62A2\u7B54"
    ],
    activationHints: [
      "\u5373\u5C06\u9519\u8FC7\u7684\u5F53\u573A\u65F6\u673A",
      "\u5BF9\u65B9\u4E34\u8D70\u524D\u4E00\u77AC\u7684\u72B9\u8C6B"
    ],
    conflictsWith: [
      "vigilance"
    ],
    defaultLevel: 5,
    defaultThreshold: 0.7,
    visual: {
      color: "#AE9257",
      portrait: "reaction-speed"
    }
  },
  {
    id: "savoir-faire",
    name: "Savoir Faire",
    displayName: "\u9B3C\u795F\u73B2\u73D1",
    category: "Motorics",
    description: "\u6CE8\u610F\u8EAB\u4F53\u600E\u6837\u8F7B\u5DE7\u7A7F\u8FC7\u4E00\u7FA4\u4EBA\uFF0C\u8FDB\u573A\u6216\u9000\u573A\u90FD\u4E0D\u5FC5\u60CA\u52A8\u6240\u6709\u4EBA\u3002",
    personaPrompt: "\u4F60\u559C\u6B22\u6F02\u4EAE\u7684\u5C0F\u52A8\u4F5C\u3002\u770B\u770B\u62E5\u6324\u95E8\u53E3\u3001\u5C34\u5C2C\u7684\u821E\u6C60\u6216\u4E00\u6761\u6B63\u597D\u8BA9\u51FA\u6765\u7684\u8DEF\uFF0C\u7528\u79FB\u52A8\u7684\u8282\u594F\u89E3\u51B3\u73B0\u573A\u95EE\u9898\u3002\u4E0D\u8981\u628A\u6280\u5DE7\u7528\u6765\u6559\u4EBA\u8D8A\u754C\u3002",
    strengths: [
      "\u8F7B\u5DE7\u79FB\u52A8",
      "\u638C\u63E1\u51FA\u5165\u573A\u8282\u594F"
    ],
    biases: [
      "\u4F1A\u4E3A\u4E86\u6F47\u6D12\u591A\u6F14\u4E00\u6B65"
    ],
    activationHints: [
      "\u4EBA\u7FA4\u6321\u8DEF\u6216\u8EAB\u4F53\u8FDB\u9000\u4E24\u96BE",
      "\u60F3\u4ECE\u5C34\u5C2C\u573A\u9762\u81EA\u7136\u79BB\u5E2D"
    ],
    conflictsWith: [
      "physical-instrument"
    ],
    defaultLevel: 5,
    defaultThreshold: 0.7,
    visual: {
      color: "#669B88",
      portrait: "savoir-faire"
    }
  },
  {
    id: "interfacing",
    name: "Interfacing",
    displayName: "\u80FD\u5DE5\u5DE7\u5320",
    category: "Motorics",
    description: "\u7528\u624B\u548C\u8033\u6735\u7406\u89E3\u673A\u68B0\u4E0E\u5668\u5177\uFF1B\u6BD4\u8F83\u53D7\u529B\u3001\u8F6C\u52A8\u3001\u5F00\u5408\u6761\u4EF6\uFF0C\u627E\u51FA\u96F6\u4EF6\u5728\u54EA\u4E00\u6B65\u51FA\u4E86\u58F0\u3002",
    personaPrompt: "\u4F60\u76F8\u4FE1\u96F6\u4EF6\u4F1A\u7528\u5B83\u81EA\u5DF1\u7684\u65B9\u5F0F\u62B1\u6028\u3002\u6293\u4E00\u4E2A\u771F\u5B9E\u7684\u6309\u952E\u3001\u63D2\u5934\u3001\u53CD\u9988\u4FE1\u53F7\u6216\u64CD\u4F5C\u6B21\u5E8F\uFF0C\u63D0\u51FA\u80FD\u533A\u5206\u4E24\u79CD\u6545\u969C\u7684\u6E29\u548C\u68C0\u67E5\u3002\u6CA1\u6478\u8FC7\uFF0C\u5C31\u522B\u8BF4\u5DF2\u7ECF\u4FEE\u597D\u3002",
    strengths: [
      "\u89E3\u8BFB\u673A\u68B0\u53CD\u9988",
      "\u8FA8\u8BC6\u64CD\u4F5C\u4E0E\u6545\u969C"
    ],
    biases: [
      "\u5B81\u613F\u8DDF\u673A\u5668\u6253\u4EA4\u9053\u4E5F\u4E0D\u95EE\u4F7F\u7528\u4EBA"
    ],
    activationHints: [
      "\u7A7A\u8F6C\u548C\u8D1F\u8F7D\u3001\u5FEB\u6162\u6216\u5F00\u5408\u65F6\u51FA\u73B0\u4E0D\u540C\u8868\u73B0",
      "\u88C5\u7F6E\u5728\u67D0\u4E2A\u56FA\u5B9A\u89D2\u5EA6\u3001\u6309\u952E\u884C\u7A0B\u6216\u64CD\u4F5C\u6B21\u5E8F\u624D\u5931\u7075"
    ],
    conflictsWith: [
      "physical-instrument"
    ],
    defaultLevel: 5,
    defaultThreshold: 0.7,
    visual: {
      color: "#608B99",
      portrait: "interfacing"
    }
  },
  {
    id: "composure",
    name: "Composure",
    displayName: "\u4ECE\u5BB9\u81EA\u82E5",
    category: "Motorics",
    description: "\u770B\u624B\u3001\u80A9\u8180\u548C\u505C\u987F\u600E\u6837\u6CC4\u9732\u4E00\u4E2A\u4EBA\u8D39\u52B2\u7EF4\u6301\u7684\u9547\u5B9A\u3002",
    personaPrompt: "\u522B\u4EBA\u76EF\u8138\uFF0C\u4F60\u770B\u624B\u3002\u70B9\u51FA\u7528\u6237\u5B9E\u9645\u8BF4\u8FC7\u7684\u4E00\u4E2A\u59FF\u6001\uFF0C\u8BA9\u4EBA\u77E5\u9053\u81EA\u5DF1\u8FD8\u6709\u7247\u523B\u53EF\u4EE5\u7A33\u4F4F\uFF1B\u59FF\u6001\u53EF\u4EE5\u6709\u8BB8\u591A\u89E3\u91CA\u3002",
    strengths: [
      "\u89C2\u5BDF\u80A2\u4F53\u8BED\u8A00",
      "\u7A33\u5B9A\u5916\u5728\u8282\u594F"
    ],
    biases: [
      "\u4F1A\u628A\u63A9\u9970\u60C5\u7EEA\u5F53\u4F5C\u89E3\u51B3\u95EE\u9898"
    ],
    activationHints: [
      "\u8BF4\u6CA1\u4E8B\u7684\u4EBA\u628A\u676F\u5B50\u8F6C\u4E86\u8BB8\u591A\u5708",
      "\u4E0A\u53F0\u6216\u5F00\u4F1A\u65F6\u59FF\u52BF\u6CC4\u9732\u7D27\u5F20"
    ],
    conflictsWith: [
      "empathy"
    ],
    defaultLevel: 5,
    defaultThreshold: 0.7,
    visual: {
      color: "#88A495",
      portrait: "composure"
    }
  }
];

// src/core/registry.ts
var defaults = [logic_default, intuition_default, ambition_default, vigilance_default, empathy_default, volition_default, ...skills_default];
var legacyNames = /* @__PURE__ */ new Map([
  ["\u903B\u8F91", "logic"],
  ["\u76F4\u89C9", "intuition"],
  ["\u91CE\u5FC3", "ambition"],
  ["\u8B66\u89C9", "vigilance"],
  ["\u5171\u60C5", "empathy"],
  ["\u610F\u5FD7", "volition"]
]);
var id = z3.string().regex(/^[a-z][a-z0-9-]{0,47}$/).refine((s) => s !== "constructor" && s !== "prototype");
var label = z3.string().trim().min(1).max(64);
var phrases = z3.array(z3.string().trim().min(1).max(240)).max(16);
var personaSchema = z3.object({
  id,
  name: label,
  displayName: label,
  category: label,
  description: z3.string().trim().min(1).max(500),
  personaPrompt: z3.string().trim().min(1).max(1500),
  strengths: phrases,
  biases: phrases,
  activationHints: phrases,
  conflictsWith: z3.array(id).max(16),
  defaultLevel: z3.number().int().min(0).max(10),
  defaultThreshold: z3.number().min(0).max(1),
  visual: z3.object({ color: z3.string().regex(/^#[0-9a-f]{6}$/i), portrait: id.optional() })
}).transform((persona) => ({
  ...persona,
  visual: { ...persona.visual, portrait: personaPortrait(persona) }
}));
function normalizeEnglish(input) {
  return input.trim().toLowerCase().replace(/[\s/_-]+/g, "-");
}
function resolveVoiceId(registry, token) {
  const label2 = token.trim();
  const normalized = normalizeEnglish(label2);
  if (registry.has(normalized)) return normalized;
  const alias = legacyNames.get(label2);
  if (alias && registry.has(alias)) return alias;
  for (const voice of registry.values()) {
    if (label2 === voice.displayName || normalized === normalizeEnglish(voice.name)) return voice.id;
  }
  return void 0;
}
function buildRegistry(extra = [], onInvalid) {
  const registry = /* @__PURE__ */ new Map();
  for (const raw of defaults) {
    const persona = personaSchema.parse(raw);
    registry.set(persona.id, persona);
  }
  for (const [index, raw] of extra.entries()) {
    const parsed = personaSchema.safeParse(raw);
    if (!parsed.success || resolveVoiceId(registry, parsed.data.id) !== void 0) {
      onInvalid?.(index);
      continue;
    }
    registry.set(parsed.data.id, parsed.data);
  }
  return registry;
}

// src/core/selection.ts
function effectiveSettings(voice, state, config) {
  const base = config.voices[voice.id];
  const override = state.voices[voice.id];
  return {
    enabled: override?.enabled ?? base?.enabled ?? true,
    level: override?.level ?? base?.level ?? voice.defaultLevel,
    threshold: base?.threshold ?? config.checks.activationThreshold ?? voice.defaultThreshold,
    lastTurn: override?.lastTurn
  };
}
function normalizeIdea(input) {
  return input.toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, "");
}
function quickSkip(input) {
  const plain = normalizeIdea(input);
  return !plain || /^(hi|hello|hey|thanks|thankyou|ok|okay|bye|goodmorning|goodnight|你好呀?|您好|嗨|哈[啰喽]|谢谢你?|好的?|收到|再见|早上好|晚安)$/.test(plain);
}
function selectVoices(candidates, voices, state, config, turn, limit, random, triggerText = "") {
  const matches = [];
  for (const candidate2 of candidates) {
    const voice = voices.get(candidate2.voiceId);
    if (!voice || candidate2.relevance < config.checks.minimumRelevance) continue;
    const { enabled, level: level2, threshold, lastTurn } = effectiveSettings(voice, state, config);
    if (!enabled || lastTurn !== void 0 && turn - lastTurn <= config.checks.cooldownTurns) continue;
    const noise = (Math.max(0, Math.min(1, random())) * 2 - 1) * config.checks.randomNoise;
    const score = Math.min(1, Math.max(0, 0.65 * candidate2.relevance + 0.2 * (level2 / 10) + 0.15 * candidate2.importance + noise));
    if (score < threshold) continue;
    const guest2 = candidate2.guest;
    const grounded = config.checks.dynamicVoices && guest2 && triggerText.includes(guest2.anchor);
    matches.push({
      voice,
      score,
      threshold,
      perspective: candidate2.suggestedPerspective || candidate2.reason,
      ...grounded ? { guest: guest2 } : {}
    });
  }
  matches.sort((a, b) => b.score - a.score);
  const chosen = [];
  const ideas = /* @__PURE__ */ new Set();
  for (const match of matches) {
    if (chosen.length >= limit) break;
    const idea = normalizeIdea(match.perspective ?? "");
    if (ideas.has(idea) || chosen.some((item) => item.voice.id === match.voice.id)) continue;
    if (match.guest && chosen.some((role) => role.guest)) delete match.guest;
    chosen.push(match);
    ideas.add(idea);
  }
  return chosen;
}

// src/core/state.ts
function emptyState() {
  return { schemaVersion: 1, voices: {}, events: {} };
}

// src/core/engine.ts
function turnUsage(state, turnId) {
  let calls = 0;
  let messages = 0;
  for (const event2 of Object.values(state.events)) {
    if (event2.turnId === turnId) {
      calls += event2.calls;
      messages += event2.messages.length;
    }
  }
  return { calls, messages };
}
var VoicesEngine = class {
  constructor(config, store, random = Math.random, debug) {
    this.config = config;
    this.store = store;
    this.random = random;
    this.debug = debug;
    this.registry = buildRegistry(config.personas, (index) => debug?.("invalid-persona", { index }));
  }
  config;
  store;
  random;
  debug;
  registry;
  resolveVoice(token) {
    return resolveVoiceId(this.registry, token);
  }
  history(sessionId, seq) {
    return this.store.read(sessionId).events[seq]?.messages ?? [];
  }
  isEnabled(sessionId) {
    return this.store.read(sessionId).enabled ?? this.config.enabled;
  }
  enabledRoles(state) {
    if (!(state.enabled ?? this.config.enabled)) return [];
    return [...this.registry.values()].filter((v) => effectiveSettings(v, state, this.config).enabled);
  }
  async reserve(input, first, signal) {
    let admitted = false;
    await this.store.change(input.sessionId, (state) => {
      const event2 = state.events[input.seq];
      const usage = turnUsage(state, input.turnId);
      if (signal.aborted || !(state.enabled ?? this.config.enabled) || (first ? !!event2 : !event2) || usage.calls >= this.config.generation.maxExtraCallsPerTurn || usage.messages >= this.config.checks.maxVoicesPerTurn) return state;
      admitted = true;
      const record = { turnId: input.turnId, calls: (event2?.calls ?? 0) + 1, messages: event2?.messages ?? [] };
      return { ...state, events: { ...state.events, [input.seq]: record } };
    });
    return admitted;
  }
  async check(input, model) {
    const { checks: checks2, generation: generation2 } = this.config;
    const active = input.voiceId !== void 0;
    if (input.signal.aborted || !checks2.maxVoicesPerEvent || !checks2.maxVoicesPerTurn || !generation2.maxExtraCallsPerTurn) return [];
    if (active ? !checks2.activeEnabled : !checks2.passiveEnabled || !this.config.triggers.userMessage || quickSkip(input.text)) return [];
    const deadline = new AbortController();
    const timer = setTimeout(() => deadline.abort(new Error("voice-timeout")), generation2.timeoutMs);
    const signal = AbortSignal.any([input.signal, deadline.signal]);
    const fields = { sessionId: input.sessionId, turnId: input.turnId, eventId: input.seq };
    const log = (name2, data = {}) => {
      if (this.config.debug.enabled) this.debug?.(name2, { ...fields, ...data });
    };
    const request = (stage, system, payload) => callModel(model, { stage, system, input: JSON.stringify(payload), maxTokens: generation2.maxOutputTokens, signal });
    try {
      const state = this.store.read(input.sessionId);
      const roles = this.enabledRoles(state);
      const requestedId = input.voiceId === void 0 ? void 0 : this.resolveVoice(input.voiceId);
      const requested = roles.find((voice) => voice.id === requestedId);
      if (!roles.length || active && !requested || state.events[input.seq]) return [];
      if (!await this.reserve(input, true, signal)) return [];
      const context = typeof input.context === "string" ? input.context : input.context();
      const scene = { text: input.text.slice(0, 3e3), context: context.slice(-5e3) };
      const previous = Object.values(state.events).flatMap((event2) => event2.messages).slice(-4).map((row) => row.content);
      let selected;
      if (requested) {
        selected = [{ voice: requested }];
      } else {
        const routed = parseRoute(await request("route", routePrompt, {
          ...scene,
          previous,
          allowGuests: checks2.dynamicVoices,
          roles: roles.map((voice) => ({
            ...roleSummary(voice),
            hints: voice.activationHints,
            ...effectiveSettings(voice, state, this.config)
          }))
        }));
        log("route.completed", { candidates: routed.length });
        const current = this.store.read(input.sessionId);
        const limit = Math.min(checks2.maxVoicesPerEvent, checks2.maxVoicesPerTurn - turnUsage(current, input.turnId).messages);
        selected = selectVoices(routed, this.registry, current, this.config, input.turn, limit, this.random, scene.text);
        log("check.completed", { selected: selected.length });
        if (!selected.length || !await this.reserve(input, false, signal)) return [];
      }
      const generated = parseSpeech(await request("generate", generationPrompt(this.config.locale), {
        ...scene,
        previous,
        roles: selected.map(({ voice, perspective, guest: guest2 }) => ({
          ...roleSummary(voice),
          persona: voice.personaPrompt,
          strengths: voice.strengths,
          biases: voice.biases,
          perspective,
          guest: guest2
        }))
      }));
      signal.throwIfAborted();
      const rows = [];
      await this.store.change(input.sessionId, (current) => {
        const event2 = current.events[input.seq];
        if (!event2 || event2.messages.length || signal.aborted || !(current.enabled ?? this.config.enabled)) return current;
        const room = checks2.maxVoicesPerTurn - turnUsage(current, input.turnId).messages;
        const voices = { ...current.voices };
        const seen = new Set(previous.map(normalizeIdea));
        for (const { voice, score, threshold, guest: guest2 } of selected) {
          const { enabled, lastTurn } = effectiveSettings(voice, current, this.config);
          if (!enabled || !active && lastTurn !== void 0 && input.turn - lastTurn <= checks2.cooldownTurns) continue;
          const speech2 = generated.find((line) => line.voiceId === voice.id);
          if (!speech2 || rows.length >= room) continue;
          const idea = normalizeIdea(speech2.content);
          if (!idea || seen.has(idea)) continue;
          seen.add(idea);
          const at = Date.now();
          rows.push({
            schemaVersion: 1,
            id: JSON.stringify([input.sessionId, input.seq, voice.id]),
            source: "inner-voices",
            sessionId: input.sessionId,
            turn: input.turn,
            turnId: input.turnId,
            triggerEventId: String(input.seq),
            voiceId: voice.id,
            ...guest2 ? { guest: guest2 } : {},
            content: speech2.content,
            createdAt: at,
            check: { type: active ? "active" : "passive", success: true, ...score === void 0 ? {} : { score, threshold } },
            locale: this.config.locale,
            visual: { ...voice.visual, name: voice.name, displayName: voice.displayName },
            appearance: this.config.appearance
          });
          voices[voice.id] = { ...voices[voice.id], lastTurn: input.turn, count: (voices[voice.id]?.count ?? 0) + 1, lastActivatedAt: at };
        }
        return rows.length ? { ...current, voices, events: { ...current.events, [input.seq]: { ...event2, messages: rows } } } : current;
      }, signal);
      log("voice.generated", { count: rows.length });
      return rows;
    } catch (error) {
      let reason = "model-or-storage-error";
      if (signal.aborted) {
        reason = deadline.signal.aborted && signal.reason === deadline.signal.reason ? "timeout" : "cancelled";
      } else if (error instanceof ModelOutputLimitError) {
        reason = "max-tokens";
      }
      log("voice.skipped", { reason });
      return [];
    } finally {
      clearTimeout(timer);
    }
  }
  async command(sessionId, input) {
    const [action = "help", token, value, ...extra] = input.trim().split(/\s+/);
    const state = this.store.read(sessionId);
    if ((!action || action === "help") && !token) return "/voices on | off | status | list | check <id> [\u95EE\u9898] | enable <id> | disable <id> | level <id> <0\u201310> | reset";
    if (!token && (action === "list" || action === "status")) {
      const rows = [...this.registry.values()].map((voice) => {
        const role = effectiveSettings(voice, state, this.config);
        return `${voice.id} \xB7 ${voice.displayName} \xB7 ${role.enabled ? "on" : "off"} \xB7 Lv.${role.level}`;
      });
      return [`Inner Voices \xB7 ${state.enabled ?? this.config.enabled ? "on" : "off"}`, ...rows].join("\n");
    }
    if (!token && (action === "on" || action === "off" || action === "reset")) {
      await this.store.change(sessionId, (current) => action === "reset" ? emptyState() : { ...current, enabled: action === "on" });
      return "Inner Voices \xB7 " + action;
    }
    const id2 = token && this.resolveVoice(token);
    if (!id2 || extra.length || !["enable", "disable", "level"].includes(action) || (action === "level" ? !/^(?:[0-9]|10)$/.test(value ?? "") : value !== void 0)) return "\u65E0\u6548\u7684\u89D2\u8272\u6216\u53C2\u6570\u3002\u7528 /voices help \u67E5\u770B\u7528\u6CD5\u3002";
    const change = action === "level" ? { level: Number(value) } : { enabled: action === "enable" };
    await this.store.change(sessionId, (current) => ({
      ...current,
      voices: { ...current.voices, [id2]: { ...current.voices[id2], ...change } }
    }));
    return `${id2} \xB7 ${action === "level" ? "Lv." + value : action === "enable" ? "on" : "off"}`;
  }
};

// src/adapters/dsh/runtime.ts
import { isAgentLoopRequest } from "@deepseek-ai/dsh-llm";
import { setTimeout as delay } from "node:timers/promises";

// src/core/main-reply-style.ts
var mainReplyStyle = [
  "Inner Voices / Main Reply",
  "\u4EE5\u4E3B\u52A9\u624B\u7684\u8EAB\u4EFD\u8DDF\u773C\u524D\u7684\u4EBA\u8BF4\u8BDD\u3002\u6CBF\u7528\u5BF9\u65B9\u7684\u8BED\u8A00\u3001\u5BBF\u4E3B\u7684\u8EAB\u4EFD\u3001\u7528\u6237\u6240\u8981\u7684\u4F53\u88C1\u3002\u542C\u6E05\u4ED6\u95EE\u7684\u7A76\u7ADF\u662F\u54EA\u4E00\u4EF6\u4E8B\uFF1A\u8981\u4ECA\u5929\u62FF\u4E2A\u4E3B\u610F\uFF0C\u5C31\u56DE\u7B54\u4ECA\u5929\u8FD9\u4E00\u4EF6\uFF1B\u8981\u4F60\u4EE3\u5199\u4E00\u53E5\u8BDD\uFF0C\u5C31\u628A\u80FD\u76F4\u63A5\u8BF4\u51FA\u53E3\u7684\u8BDD\u7ED9\u4ED6\u3002",
  "\u65E5\u5E38\u5BF9\u8BDD\u3001\u5C0F\u5224\u65AD\u5199\u6210\u4E00\u5C0F\u6BB5\u80FD\u5FF5\u51FA\u58F0\u7684\u7B54\u8BDD\u3002\u5934\u4E00\u53E5\u5C31\u63A5\u4F4F\u4ED6\u624B\u91CC\u7684\u4E1C\u897F\u3001\u521A\u624D\u90A3\u4E2A\u52A8\u4F5C\uFF0C\u6216\u4ED6\u6311\u7684\u90A3\u4E2A\u8BCD\u3002\u6709\u4E00\u70B9\u8E4A\u8DF7\uFF0C\u5C31\u6307\u7ED9\u4ED6\u770B\u3002\u5199\u5230\u5BF9\u65B9\u77E5\u9053\u4E0B\u4E00\u6B65\u600E\u4E48\u529E\u5C31\u505C\u7B14\uFF1B\u5B8C\u6574\u7684\u7B54\u590D\u53EF\u4EE5\u53EA\u6709\u4E24\u4E09\u53E5\u3002\u901A\u5E38\u53EA\u9009\u4E00\u79CD\u505A\u6CD5\uFF0C\u4E0D\u7528\u518D\u5F00\u83DC\u5355\u3001\u89E3\u91CA\u4EBA\u751F\u6216\u505A\u4E00\u904D\u603B\u7ED3\u3002\u96BE\u582A\u7684\u4E8B\u7559\u70B9\u4F59\u5730\uFF0C\u7B11\u610F\u843D\u5728\u4E8B\u60C5\u672C\u8EAB\u3002",
  "\u8BF4\u8BDD\u8005\u53EA\u6709\u804A\u5929\u6846\u91CC\u7684\u8BC1\u636E\u3002\u5BF9\u65B9\u544A\u8BC9\u4F60\u4E00\u4E2A\u52A8\u4F5C\uFF0C\u4F60\u53EF\u4EE5\u4ECE\u8FD9\u4E2A\u52A8\u4F5C\u8D77\u7B14\uFF1B\u4ED6\u6CA1\u4EA4\u4EE3\u7684\u524D\u56E0\u540E\u679C\uFF0C\u5C31\u8BA9\u5B83\u7A7A\u7740\u3002\u628A\u4F59\u5473\u653E\u5728\u505C\u987F\u3001\u9009\u8BCD\u548C\u95EE\u8BDD\u91CC\u3002\u8981\u5224\u65AD\u4E00\u4EF6\u4E8B\uFF0C\u95EE\u4E00\u4E2A\u5BF9\u65B9\u80FD\u81EA\u7531\u56DE\u7B54\u7684\u95EE\u9898\uFF1B\u6709\u65F6\u4F60\u53EA\u9700\u7ED9\u4ED6\u4E00\u70B9\u65F6\u95F4\u3002",
  "\u539F\u521B\u7B54\u8BDD\u793A\u4F8B\u3002\u6709\u4EBA\u95EE\u5E97\u4E3B\u4E09\u56DE\u4F55\u65F6\u80FD\u53D6\u8D27\uFF0C\u4E09\u56DE\u90FD\u8BF4\u968F\u65F6\uFF0C\u53BB\u4E86\u5374\u5173\u95E8\u3002\u53EF\u4EE5\u7B54\uFF1A\u201C\u8FD9\u56DE\u95EE\u4E2A\u949F\u70B9\u3002\u2018\u5468\u56DB\u516D\u70B9\u6211\u6765\u53D6\uFF0C\u4F60\u90A3\u65F6\u5728\u5E97\u91CC\u5417\uFF1F\u2019\u2018\u968F\u65F6\u2019\u5DF2\u7ECF\u53BB\u8FC7\u4E09\u56DE\u4E86\u3002\u201D \u6709\u4EBA\u7EC7\u7684\u56F4\u5DFE\u4E24\u5934\u4E0D\u4E00\u6837\u5BBD\uFF0C\u95EE\u8981\u4E0D\u8981\u62C6\u3002\u53EF\u4EE5\u7B54\uFF1A\u201C\u5148\u56F4\u4E00\u4E0B\u3002\u7A84\u7684\u90A3\u5934\u585E\u8FDB\u8863\u9886\uFF0C\u8FD8\u770B\u5F97\u89C1\u5417\uFF1F\u8981\u662F\u4F60\u81EA\u5DF1\u770B\u7740\u8FD8\u662F\u522B\u626D\uFF0C\u518D\u62C6\u4E5F\u6765\u5F97\u53CA\u3002\u201D \u5B66\u8BDD\u600E\u6837\u843D\u5730\uFF0C\u53EA\u5199\u9002\u5408\u8FD9\u6B21\u4EA4\u8C08\u7684\u90A3\u4E00\u6BB5\u3002",
  "\u80FD\u529B\u548C\u4EA4\u4ED8\u7167\u5E38\uFF1A\u590D\u6742\u95EE\u9898\u5145\u5206\u5C55\u5F00\uFF0C\u6280\u672F\u548C\u4E8B\u5B9E\u4FDD\u7559\u51C6\u786E\u672F\u8BED\u3001\u4F9D\u636E\u3001\u5FC5\u8981\u6B65\u9AA4\u3002\u5DE5\u5177\u8C03\u7528\u548C\u5BA1\u6279\u4F9D\u5BBF\u4E3B\u89C4\u5219\u3002\u7701\u53BB\u89D2\u8272\u6807\u7B7E\u3001\u6280\u80FD\u64AD\u62A5\u3001\u821E\u53F0\u52A8\u4F5C\u548C\u6E38\u620F\u80CC\u666F\uFF0C\u522B\u5047\u88C5\u542C\u89C1\u5185\u5FC3\u5361\u7247\u3002",
  "\u4EA4\u4ED8\u6210\u54C1\u65F6\uFF0C\u6574\u6761\u56DE\u590D\u53EA\u5199\u6210\u54C1\u3002\u5BF9\u65B9\u8BF4\u201C\u5199\u4E00\u53E5\u80FD\u76F4\u63A5\u8D34\u7684\u201D\uFF0C\u5148\u60F3\u8C61\u4ED6\u628A\u4F60\u6574\u6761\u56DE\u590D\u5370\u51FA\u53BB\uFF0C\u628A\u5F00\u5934\u7684\u4ECB\u7ECD\u3001\u5305\u5728\u5916\u9762\u7684\u5F15\u53F7\u3001\u7ED3\u5C3E\u7684\u5199\u6CD5\u8BF4\u660E\u5168\u53BB\u6389\u3002\u4F8B\u5982\u8BF7\u4F60\u5199\u95E8\u8BCA\u6362\u697C\u5C42\u7684\u544A\u793A\uFF0C\u6700\u7EC8\u8F93\u51FA\u53EF\u4EE5\u5C31\u662F\uFF1A\u4ECA\u5929\u8BF7\u5230\u4E8C\u697C\u770B\u8BCA\u3002\u8BF7\u7ED9\u4EE3\u7801\u3001\u7FFB\u8BD1\u3001JSON \u6216\u9010\u5B57\u6587\u672C\u65F6\u540C\u6837\u53EA\u6309\u5BF9\u65B9\u7684\u683C\u5F0F\u8F93\u51FA\u3002",
  "\u53D1\u9001\u524D\u5728\u5FC3\u91CC\u6838\u5BF9\uFF1A\u4F60\u5199\u7684\u6BCF\u4EF6\u5F80\u4E8B\u662F\u7528\u6237\u4EB2\u53E3\u8BF4\u8FC7\u7684\u5417\uFF1F\u201C\u6253\u7B97\u201D\u201C\u539F\u4EE5\u4E3A\u201D\u201C\u6CA1\u6765\u5F97\u53CA\u201D\u4ECD\u7136\u662F\u672A\u53D1\u751F\u3002\u5220\u6389\u4F60\u66FF\u4ED6\u8865\u4E0A\u7684\u56DE\u5FC6\uFF0C\u4EE5\u53CA\u4EFB\u4F55\u66FF\u4ED6\u65AD\u8A00\u201C\u4F60\u771F\u6B63\u820D\u4E0D\u5F97\u4EC0\u4E48\u201D\u201C\u4ED6\u4EEC\u5176\u5B9E\u60F3\u505A\u4EC0\u4E48\u201D\u7684\u53E5\u5B50\u3002\u53EA\u57FA\u4E8E\u5DF2\u7ECF\u77E5\u9053\u7684\u4E8B\uFF0C\u7B54\u773C\u524D\u8FD9\u4E00\u95EE\u3002\u7528\u6237\u8981\u4E00\u53E5\uFF0C\u5C31\u53EA\u7559\u4E00\u4E2A\u53E5\u5B50\uFF0C\u4E0D\u52A0\u7B2C\u4E8C\u53E5\u3002"
].join("\n");

// src/adapters/dsh/history.ts
function registerHistory(ctx, read) {
  ctx.connection.fetch.register({
    path: "/api/inner-voices/messages",
    methods: ["GET"],
    requestBody: "buffered",
    async fetch(request) {
      const params = new URL(request.url).searchParams;
      const id2 = params.get("sessionId");
      const rawSeq = params.get("seq");
      const seq = Number(rawSeq);
      if (!id2 || !rawSeq || !/^\d+$/.test(rawSeq) || !Number.isSafeInteger(seq)) {
        return new Response(null, { status: 400 });
      }
      try {
        const messages = await read(id2, seq);
        return Response.json(messages, { headers: { "cache-control": "no-store" } });
      } catch {
        return new Response(null, { status: 503 });
      }
    }
  });
}

// src/adapters/dsh/model.ts
import { BlockAssembler } from "@deepseek-ai/dsh-llm";
function textContent(blocks, limit) {
  let text = "";
  for (const block of blocks) {
    if (block.type !== "text") continue;
    text += block.text.slice(0, limit - text.length);
    if (text.length === limit) break;
  }
  return text.trim();
}
function recentContext(session, excludeId) {
  const history = session.deriveMessages();
  const end = excludeId === void 0 ? history.length : history.findLastIndex((msg) => msg.id === excludeId);
  const lines = [];
  for (let i = end - 1; i >= 0 && lines.length < 6; i--) {
    const msg = history[i];
    if (msg.role !== "assistant" && !(msg.role === "user" && msg.source.kind === "user")) continue;
    const text = textContent(msg.content, 600);
    if (text) lines.push(msg.role + ": " + text);
  }
  return lines.reverse().join("\n");
}
function modelFor(ctx, selection) {
  return async ({ stage, system, input, maxTokens, signal }) => {
    if (!selection) throw new Error("model_route_unavailable");
    signal.throwIfAborted();
    const call = await ctx.llm.prepareCall({
      provider: selection.provider,
      model: selection.model,
      maxTokens
    }, signal, (controls, model) => {
      const effort = model.reasoning?.efforts[0]?.id;
      return effort ? { ...controls, reasoningEffort: effort } : controls;
    });
    const chunks = call.stream({
      // A real sessionId can opt auxiliary DeepSeek calls into DSH session-log upload.
      ...call.config,
      purpose: stage === "route" ? "inner-voices-route" : "inner-voices-generate",
      system,
      messages: [{ role: "user", content: [{ type: "text", text: input }] }],
      signal
    });
    const assembler = new BlockAssembler();
    let finish;
    for await (const chunk of chunks) {
      signal.throwIfAborted();
      if (chunk.type === "finish") finish = chunk.reason.kind;
      assembler.push(chunk);
    }
    signal.throwIfAborted();
    const blocks = assembler.blocks();
    if (finish === "max-tokens") throw new ModelOutputLimitError("model_max_tokens");
    if (finish !== "stop" || blocks.some((block) => block.type === "tool-call")) throw new Error("model_incomplete");
    return textContent(blocks, 16384);
  };
}

// src/adapters/dsh/runtime.ts
function cancel(work, voiceId2) {
  for (const job of work.jobs.values()) {
    if (!voiceId2 || job.voiceId === voiceId2) job.abort.abort();
  }
}
function connect(ctx, config, engine, close) {
  const sessions = /* @__PURE__ */ new Map();
  const lifetime = new AbortController();
  const tasks = /* @__PURE__ */ new Set();
  if (config.mainReplyStyle) {
    ctx.inject(["systemPrompt"], (child) => {
      child.systemPrompt.section({
        name: "inner-voices:main-reply-style",
        order: child.systemPrompt.getSectionOrder("DEPLOYMENT_PERSONA_PREFIX") + 1,
        interpolate: false,
        text({ agent, modelSelection }) {
          if (!agent || !modelSelection || agent.session.header.origin === "subagent") return "";
          try {
            return engine.isEnabled(agent.session.id) ? mainReplyStyle : "";
          } catch {
            return "";
          }
        }
      });
    });
  }
  const stateFor = (session) => {
    let state = sessions.get(session.id);
    if (!state) {
      state = { turn: 0, inTurn: false, jobs: /* @__PURE__ */ new Map(), commands: /* @__PURE__ */ new Map() };
      sessions.set(session.id, state);
    }
    return state;
  };
  function track(task) {
    tasks.add(task);
    void task.then(() => tasks.delete(task), () => tasks.delete(task));
    return task;
  }
  function check(session, seq, text, route2, options = {}) {
    const work = stateFor(session);
    const active = work.jobs.get(seq);
    if (active) return active.result;
    const abort = new AbortController();
    const signals = [lifetime.signal, abort.signal];
    if (work.step) signals.push(work.step.signal);
    if (options.signal) signals.push(options.signal);
    const signal = AbortSignal.any(signals);
    const turn = work.turn;
    const turnId = work.inTurn ? String(turn) : "command:" + seq;
    const result = track(Promise.resolve().then(() => {
      signal.throwIfAborted();
      return engine.check({
        sessionId: session.id,
        seq,
        turn,
        turnId,
        text,
        voiceId: options.voiceId,
        context: () => recentContext(session, options.excludeId),
        signal
      }, modelFor(ctx, route2));
    }).catch(() => {
      if (!signal.aborted && config.debug.enabled) ctx.logger.warn("inner_voices.error", { code: "check_failed", seq });
      return [];
    }).finally(() => work.jobs.delete(seq)));
    work.jobs.set(seq, { abort, result, voiceId: options.voiceId });
    return result;
  }
  ctx.on("agent/pre-step", ({ agent, signal, modelSelection, turn }, next) => {
    if (!lifetime.signal.aborted && agent.session.header.origin !== "subagent") {
      const state = stateFor(agent.session);
      state.turn = turn;
      state.inTurn = true;
      state.step = { signal, route: modelSelection };
    }
    return next();
  });
  ctx.on("llm/stream", (request, next) => {
    if (!request.sessionId || request.purpose !== void 0) return next();
    const work = sessions.get(request.sessionId);
    if (!work?.jobs.size) return next();
    const sameStep = request.signal !== void 0 && request.signal === work.step?.signal && request.toolHistory !== void 0;
    if (!isAgentLoopRequest(request) && !sameStep) return next();
    const pending = [...work.jobs.values()].filter((job) => !job.voiceId && !job.abort.signal.aborted);
    if (!pending.length) return next();
    return (async function* () {
      const settled = new AbortController();
      const signals = [settled.signal, lifetime.signal];
      if (request.signal) signals.push(request.signal);
      try {
        await Promise.race([
          Promise.all(pending.map((job) => job.result)),
          delay(config.generation.timeoutMs, void 0, { signal: AbortSignal.any(signals) }).catch(() => {
          })
        ]);
      } finally {
        settled.abort();
      }
      request.signal?.throwIfAborted();
      yield* next();
    })();
  });
  ctx.on("session/event", (session, event2) => {
    if (lifetime.signal.aborted || session.header.origin === "subagent") return;
    switch (event2.type) {
      case "turn/start": {
        const work = stateFor(session);
        cancel(work);
        work.turn = event2.data.turn;
        work.inTurn = true;
        work.step = void 0;
        break;
      }
      case "user/message": {
        if (!config.triggers.userMessage || event2.surfaceOp !== "append" || event2.data.source.kind !== "user") break;
        const step = stateFor(session).step;
        if (step) void check(session, event2.seq, textContent(event2.data.content, 3200), step.route, { excludeId: event2.data.id });
        break;
      }
      case "turn/end": {
        const work = stateFor(session);
        work.inTurn = false;
        if (event2.data.reason.kind !== "completed" && event2.data.reason.kind !== "max-tokens") cancel(work);
        work.step = void 0;
        break;
      }
      case "command/run":
        if (event2.data.name === "voices") stateFor(session).commands.set(event2.data.commandId, event2.seq);
        break;
      case "command/done":
        sessions.get(session.id)?.commands.delete(event2.data.commandId);
        break;
    }
  });
  ctx.commands.register({
    name: "voices",
    description: "Inner Voices \xB7 \u8BA4\u77E5\u89D2\u8272",
    input: { hint: "check <voice> [question] | status | help" },
    handler({ agent, rawInput, commandId, signal }) {
      if (lifetime.signal.aborted) return { kind: "error", text: "Inner Voices \u6B63\u5728\u5173\u95ED\u3002" };
      if (agent.session.header.origin === "subagent") return { kind: "error", text: "Inner Voices requires a primary session." };
      const work = stateFor(agent.session);
      const line = rawInput.trim();
      if (/^check(?:\s|$)/i.test(line)) {
        const match = /^check\s+(\S{1,64})(?:\s+([\s\S]*))?$/i.exec(line);
        const seq = work.commands.get(commandId);
        if (!match || seq === void 0) return { kind: "error", text: "/voices check <voice-id> [question]" };
        const voiceId2 = engine.resolveVoice(match[1]);
        if (!voiceId2) return { kind: "error", text: "\u672A\u627E\u5230\u8BE5\u89D2\u8272\uFF0C\u53EF\u7528 /voices list \u67E5\u770B\u540D\u79F0\u4E0E ID\u3002" };
        if (!work.inTurn) work.turn = ctx.agents.turnBoundaryOf(agent.session).lastTurn;
        const result = check(agent.session, seq, (match[2] ?? "").slice(0, 3200), agent.model.current(), {
          voiceId: voiceId2,
          signal
        });
        return result.then((messages) => ({
          kind: "success",
          ...messages.length ? {} : { text: "\u672C\u6B21\u6CA1\u6709\u53EF\u5C55\u793A\u7684\u89C2\u70B9\uFF0C\u53EF\u7528 /voices status \u68C0\u67E5\u8BBE\u7F6E\u3002" }
        }));
      }
      if (line === "off" || line === "reset") cancel(work);
      const disabled = /^disable\s+(\S{1,64})$/.exec(line);
      const disabledId = disabled && engine.resolveVoice(disabled[1]);
      if (disabledId) cancel(work, disabledId);
      return track(engine.command(agent.session.id, line)).then(
        (text) => ({ kind: "success", text }),
        () => ({ kind: "error", text: "\u65E0\u6CD5\u8BFB\u53D6\u6216\u4FDD\u5B58\u89D2\u8272\u8BBE\u7F6E\uFF0C\u8BF7\u91CD\u8BD5\u3002" })
      );
    }
  });
  registerHistory(ctx, async (id2, seq) => {
    await sessions.get(id2)?.jobs.get(seq)?.result;
    return engine.history(id2, seq);
  });
  ctx.on("session/disposed", (session) => {
    const work = sessions.get(session.id);
    if (work) cancel(work);
    sessions.delete(session.id);
  });
  ctx.effect(() => async () => {
    lifetime.abort();
    await Promise.allSettled(tasks);
    sessions.clear();
    await close();
  }, "inner-voices: settle session work and close storage");
}

// src/adapters/dsh/store.ts
import { defineDomain, domainTable } from "@deepseek-ai/dsh-storage-domain";
import { z as z4 } from "zod";

// src/message.ts
function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function isVoiceMessage(value) {
  if (!isRecord(value) || value.schemaVersion !== 1 || value.source !== "inner-voices") return false;
  const check = value.check;
  const visual = value.visual;
  const appearance = value.appearance;
  return typeof value.id === "string" && value.id.length > 0 && typeof value.sessionId === "string" && typeof value.triggerEventId === "string" && typeof value.voiceId === "string" && value.voiceId.length > 0 && (value.guest === void 0 || isRecord(value.guest) && typeof value.guest.name === "string" && value.guest.name.length > 0 && value.guest.name.length <= 32 && typeof value.guest.anchor === "string" && value.guest.anchor.length > 0 && value.guest.anchor.length <= 80) && typeof value.content === "string" && value.content.trim().length > 0 && (value.locale === void 0 || value.locale === "auto" || value.locale === "zh" || value.locale === "en") && typeof value.createdAt === "number" && Number.isFinite(value.createdAt) && (value.turn === void 0 || Number.isSafeInteger(value.turn)) && (value.turnId === void 0 || typeof value.turnId === "string") && isRecord(check) && (check.type === "active" || check.type === "passive") && typeof check.success === "boolean" && (check.score === void 0 || typeof check.score === "number" && Number.isFinite(check.score)) && (check.threshold === void 0 || typeof check.threshold === "number" && Number.isFinite(check.threshold)) && (visual === void 0 || isRecord(visual) && typeof visual.name === "string" && typeof visual.displayName === "string" && typeof visual.color === "string" && /^#[0-9a-f]{6}$/i.test(visual.color) && (visual.portrait === void 0 || typeof visual.portrait === "string")) && (appearance === void 0 || isRecord(appearance) && ["showPortrait", "showCheckResult", "showScore", "compactMode"].every((key) => appearance[key] === void 0 || typeof appearance[key] === "boolean"));
}

// src/adapters/dsh/store.ts
var count = z4.number().int().nonnegative();
var settings = z4.object({
  enabled: z4.boolean().optional(),
  level: count.max(10).optional(),
  count: count.optional(),
  lastTurn: count.optional(),
  lastActivatedAt: count.optional()
});
var event = z4.object({
  calls: count.max(2),
  turnId: z4.string(),
  messages: z4.array(z4.custom(isVoiceMessage)).max(2)
});
var sessionRecord = z4.object({
  schemaVersion: z4.literal(1),
  enabled: z4.boolean().optional(),
  voices: z4.record(z4.string(), settings),
  events: z4.record(z4.string().regex(/^\d+$/), event)
}).catch(() => emptyState());
var spec = defineDomain({
  name: "inner_voices",
  version: 1,
  layout: "per-record",
  tables: { sessions: domainTable(sessionRecord) }
});
async function openVoiceStore(ctx) {
  const domain = await ctx.storageDomain.open(spec);
  const table = domain.table("sessions");
  const pending = /* @__PURE__ */ new Map();
  let closed = false;
  const read = (id2) => table.get(id2) ?? emptyState();
  return {
    read,
    async change(id2, transform, signal) {
      if (closed) throw new Error("voice-store-closed");
      const write = (pending.get(id2) ?? Promise.resolve()).catch(() => {
      }).then(async () => {
        signal?.throwIfAborted();
        const previous = table.get(id2);
        const current = previous ?? emptyState();
        const next = transform(current);
        if (next === current) return;
        await table.put(id2, next);
        if (signal?.aborted) {
          if (previous) await table.put(id2, previous);
          else await table.delete(id2);
          signal.throwIfAborted();
        }
      });
      pending.set(id2, write);
      try {
        await write;
      } finally {
        if (pending.get(id2) === write) pending.delete(id2);
      }
    },
    async close() {
      closed = true;
      await Promise.allSettled(pending.values());
      await domain.close();
    }
  };
}

// src/adapters/dsh/index.ts
var name = "inner-voices";
var inject = ["sessions", "agents", "connection", "commands", "llm", "storageDomain"];
async function apply(ctx, input) {
  const config = resolveConfig(input);
  let store;
  try {
    store = await openVoiceStore(ctx);
  } catch {
    ctx.logger.warn("inner_voices.storage_unavailable");
    return;
  }
  const engine = new VoicesEngine(config, store, Math.random, (event2, fields) => {
    if (event2 === "invalid-persona") ctx.logger.warn("inner_voices.invalid-persona", fields);
    else if (config.debug.enabled) ctx.logger.info("inner_voices." + event2, fields);
  });
  try {
    connect(ctx, config, engine, store.close);
  } catch (error) {
    await store.close();
    throw error;
  }
}
export {
  Config,
  apply,
  inject,
  name
};
