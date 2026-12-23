// 词形归一 + 写法表（2026-12-08 丹阳："现在我们需要的关键是，词的各种写法"）
//
// 解决三件事：
//   ① 词形：NFKC（全角→半角）、繁→简、大小写
//   ② 写法：同一件事的不同叫法（木偶/木偶记忆/dsh-puppet-memory）
//   ③ 查询扩展：查一个词，把同组的其它写法一起拿去匹配；结果里仍显示用户原话
//
// 不碰存储：表是派生数据（deep/lexicon.jsonl），删掉照常跑。

const T2S_PAIRS = [
  ["記", "记"], ["憶", "忆"], ["靈", "灵"], ["樞", "枢"], ["數", "数"], ["據", "据"],
  ["這", "这"], ["們", "们"], ["個", "个"], ["時", "时"], ["間", "间"], ["說", "说"],
  ["對", "对"], ["會", "会"], ["開", "开"], ["關", "关"], ["進", "进"], ["過", "过"],
  ["還", "还"], ["麼", "么"], ["為", "为"], ["與", "与"], ["學", "学"], ["電", "电"],
  ["話", "话"], ["錄", "录"], ["檢", "检"], ["練", "练"], ["習", "习"], ["習", "习"],
  ["書", "书"], ["簽", "签"], ["證", "证"], ["據", "据"], ["錢", "钱"], ["銀", "银"],
  ["寶", "宝"], ["貓", "猫"], ["鯨", "鲸"], ["魚", "鱼"], ["頭", "头"], ["臉", "脸"],
  ["聲", "声"], ["聽", "听"], ["寫", "写"], ["讀", "读"], ["認", "认"], ["識", "识"],
  ["麼", "么"], ["樣", "样"], ["邊", "边"], ["裡", "里"], ["裏", "里"], ["裡", "里"],
  ["從", "从"], ["來", "来"], ["後", "后"], ["前", "前"], ["實", "实"], ["現", "现"],
  ["發", "发"], ["現", "现"], ["經", "经"], ["歷", "历"], ["歷", "历"], ["題", "题"],
  ["庫", "库"], ["檔", "档"], ["類", "类"], ["總", "总"], ["結", "结"], ["統", "统"],
  ["頁", "页"], ["條", "条"], ["錯", "错"], ["誤", "误"], ["譯", "译"], ["詞", "词"],
  ["彙", "汇"], ["匯", "汇"], ["講", "讲"], ["問", "问"], ["題", "题"], ["種", "种"],
  ["種", "种"], ["屬", "属"], ["於", "于"], ["將", "将"], ["應", "应"], ["該", "该"],
  ["沒", "没"], ["無", "无"], ["幾", "几"], ["兩", "两"], ["萬", "万"], ["億", "亿"],
  ["測", "测"], ["試", "试"], ["驗", "验"], ["準", "准"], ["確", "确"], ["認", "认"],
  ["裝", "装"], ["載", "载"], ["運", "运"], ["轉", "转"], ["換", "换"], ["動", "动"],
  ["態", "态"], ["節", "节"], ["點", "点"], ["線", "线"], ["圖", "图"], ["號", "号"],
  ["碼", "码"], ["機", "机"], ["器", "器"], ["腦", "脑"], ["網", "网"], ["頁", "页"],
  ["瀏", "浏"], ["覽", "览"], ["購", "购"], ["買", "买"], ["賣", "卖"], ["價", "价"],
  ["貴", "贵"], ["費", "费"], ["單", "单"], ["雙", "双"], ["張", "张"], ["開", "开"],
  ["閉", "闭"], ["長", "长"], ["短", "短"], ["舊", "旧"], ["壞", "坏"], ["復", "复"],
  ["製", "制"], ["雜", "杂"], ["亂", "乱"], ["齊", "齐"], ["淨", "净"], ["幹", "干"],
  ["乾", "干"], ["體", "体"], ["簡", "简"], ["獨", "独"], ["創", "创"], ["產", "产"],
  ["業", "业"], ["務", "务"], ["員", "员"], ["親", "亲"], ["愛", "爱"], ["樂", "乐"],
  ["興", "兴"], ["開", "开"], ["遊", "游"], ["戲", "戏"], ["劇", "剧"], ["場", "场"],
  ["館", "馆"], ["廳", "厅"], ["廚", "厨"], ["飯", "饭"], ["麵", "面"], ["湯", "汤"],
];
const T2S = new Map(T2S_PAIRS);

// 2026-12-08 丹阳：「词表也是分文件的，别忘记了。」
// 写法表按文件分（deep/lexicon/*.jsonl），一行一组；代码里不再塞词。
// SEED_GROUPS 只留空数组，测试自带 fixture，运行时全部从文件读。
export const SEED_GROUPS = [];

export function foldText(input) {
  let s = String(input ?? "").normalize("NFKC");
  s = s.replace(/[\u3400-\u9FFF]/g, (ch) => T2S.get(ch) || ch);
  return s.toLowerCase();
}

// 一句话里出现了某组的任一写法 → 返回该组其余写法（已折叠、去重）
export function expandVariants(text, groups = SEED_GROUPS) {
  const folded = foldText(text);
  const out = new Set();
  for (const group of groups) {
    const foldedGroup = group.map((w) => foldText(w)).filter(Boolean);
    const hit = foldedGroup.some((w) => folded.includes(w));
    if (!hit) continue;
    for (const w of foldedGroup) if (!folded.includes(w)) out.add(w);
  }
  return [...out];
}

// 给检索用：原文 + 同组其它写法，拼成一段可分词文本
export function expandQueryText(text, groups = SEED_GROUPS) {
  const extra = expandVariants(text, groups);
  return extra.length ? `${text} ${extra.join(" ")}` : String(text ?? "");
}

// 表文件：一行一组 {variants:[...], note?}；读不出来就用种子，不影响检索
export function parseLexiconLines(lines) {
  const groups = [];
  for (const line of lines || []) {
    const t = String(line || "").trim();
    if (!t) continue;
    try {
      const row = JSON.parse(t);
      const variants = Array.isArray(row.variants) ? row.variants.map((x) => String(x).trim()).filter(Boolean) : [];
      if (variants.length >= 2) groups.push(variants);
    } catch { /* 坏行跳过 */ }
  }
  return groups;
}

// 两个文件写了同一件事时，不是扔掉后一组，而是并成一组：
// 2026-12-08 小狐狸审出来的——原来的「整组丢弃」会让第二组的独有写法静默消失。
export function mergeGroups(seed = SEED_GROUPS, extra = []) {
  const out = seed.map((g) => new Set(g.map((x) => String(x).trim()).filter(Boolean)));
  for (const g of extra) {
    const words = g.map((x) => String(x).trim()).filter(Boolean);
    const folded = new Set(words.map((x) => foldText(x)));
    const hits = out.filter((o) => [...o].some((w) => folded.has(foldText(w))));
    if (!hits.length) {
      out.push(new Set(words));
      continue;
    }
    for (const o of hits) for (const w of words) o.add(w);
    const merged = new Set();
    for (const o of hits) {
      for (const w of o) merged.add(w);
      out.splice(out.indexOf(o), 1);
    }
    out.push(merged);
  }
  return out.map((s) => [...s]);
}
