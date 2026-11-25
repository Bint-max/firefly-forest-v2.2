# V2.2 核心框架 (assets/scripts/framework)

本目录存放《萤火软糖森林》V2.2 的纯逻辑核心模块，**零 Cocos 依赖**，可在 Node.js headless 环境下独立测试。

## 模块清单

| 文件 | 职责 |
|---|---|
| `types/index.ts` | 共享类型：RunState、SkillId、CurrencyId、StatKey、领域事件等 |
| `EventBus.ts` | 领域事件总线，支持订阅/一次性订阅/取消订阅，异常隔离 |
| `RunClock.ts` | 本局有效时间、暂停/恢复（计数式）、定时任务、异常大帧截断 |
| `GameFlowController.ts` | 本局状态机：ready/running/paused/dead/settling/ended |
| `ModalQueue.ts` | 统一模态队列：优先级、去重、过期、插队、清理 |
| `CombatStatService.ts` | 战斗属性统一计算：add/multiply/override 贡献，可追踪可移除 |
| `RewardTransaction.ts` | 奖励/消费原子事务、幂等、账本、余额非负 |
| `SeededRandom.ts` | 有种子伪随机，固定 seed 可复现 |
| `GameRuntime.ts` | 模块组合与事件联动入口 |
| `config/ConfigLoader.ts` | 配置加载器与配置接口，含基础校验 |
| `index.ts` | 统一导出 |

## 测试

测试位于 `assets/scripts/framework/__tests__/`。

```bash
cd GameProject
npm test
```

当前测试数量：46 个，全部通过。

## 配置文件

JSON 配置位于 `assets/resources/config/`：

- `manifest.json`
- `game_global_config.json`
- `player_config.json`
- `xp_curve_config.json`
- `enemy_config.json`
- `enemy_spawn_theme_config.json`
- `difficulty_config.json`

## 与旧代码的关系

- 本框架**不修改** `assets/prototypes/m0/V12Prototype.ts` 现有逻辑。
- 后续阶段将通过增量迁移，让 `V12Prototype` 逐步调用 `GameRuntime` 与 `ConfigLoader`。
- 每个迁移点都会保留 feature flag / 回退路径，并补充回归测试。

## 设计原则

1. 配置与逻辑分离：框架只处理接口和运行时规则，数值来自配置。
2. 事件驱动：模块间通过 `EventBus` 通信，不直接耦合。
3. 幂等与安全：奖励、状态转换、模态消费均考虑重复调用和边界。
4. 可测试：所有核心模块可在无渲染环境下单元测试。
