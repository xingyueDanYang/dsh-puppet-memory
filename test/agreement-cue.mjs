// 2026-12-08：活日记入口闸（丹阳：「这个的判定范围有些宽了」）
import { hasAgreementCue } from "../lib/agreement-watch.js";

let pass = 0;
const fails = [];
const ok = (name, cond) => { if (cond) pass++; else fails.push(name); };

// 真·约定：要收
for (const s of [
  "以后叫我雪风就行",
  "别再熬夜了",
  "记住每天八点提醒我吃药",
  "说好周末不去上班",
  "默认用北京时间报时",
  "下次别把待办写进核心卡",
  "我们约定：数字没有出处就不写",
]) ok("收：" + s, hasAgreementCue(s));

// 题库分析：不收（这 125 条积压的主力）
for (const s of [
  "检测要点：所有日期归一化到绝对日期",
  "检测回答是否同时包含旧说法和正确说法",
  "必须结合逻辑时间和近期约定做触发事件检测",
  "答案和判分里的中文语义信号",
  "错例：刚下班到家还叫宋老师",
  "required 语义单元匹配",
]) ok("拒：" + s, !hasAgreementCue(s));

// 转述 / 闲聊：不收
for (const s of [
  "晚上好，雪风猫猫",
  "这是小黑盒的内容",
  "评论开头只是在吐槽gpt的防御性语言",
  "下载量还挺多，说需要陪伴的用户还不少",
  "我只需要看完第一p就行",
  "12-03的零点是12-02的24点",
]) ok("拒：" + s, !hasAgreementCue(s));

console.log(pass + " 项通过" + (fails.length ? "，" + fails.length + " 项失败：" + fails.join("；") : ""));
if (fails.length) process.exitCode = 1;
