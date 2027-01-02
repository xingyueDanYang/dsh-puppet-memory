// 语义候选重排 · 宿主组件入口（2027-01-02）
//
// 在包内 cordis.patch.yml 里注册为独立组件：id dsh-puppet-memory-semantic-rerank，
// 模块 dsh-puppet-memory/semantic-rerank。插件页「包含的组件」能看到、能开关。
//
// 这个模块自己不跑检索：它只把「组件加载着」告诉主插件（index.js 里 pre-step 的那个块）。
// 真正逻辑在 semantic-rerank.js（扩写 / 重排 / 短句闸）和 index.js 的 pre-step 注入。
// 组件被停用（插件页点关，或 profile 的 cordis.patch.yml 里给
// dsh-puppet-memory-semantic-rerank 加 disabled: true）→ apply 不跑 / 被 dispose → 主插件的重排块整轮跳过。
//
// 2027-01-02 丹阳：「我还以为你是加在插件页的组件那里了，你加吧。」

import { setSemanticRerankComponentActive } from "./index.js";

export const name = "semantic-rerank";

export function apply(ctx) {
  const on = () => setSemanticRerankComponentActive(true);
  const off = () => setSemanticRerankComponentActive(false);
  try {
    if (ctx && typeof ctx.effect === "function") {
      ctx.effect(() => { on(); return off; }, "dsh-puppet-memory: 语义候选重排");
      return;
    }
  } catch {}
  on();
}

export default { name, apply };
