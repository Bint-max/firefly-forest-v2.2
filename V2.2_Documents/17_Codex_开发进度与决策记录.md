# Codex 开发进度与决策记录

**更新日期：** 2026-11-25  
**当前任务：** XP、弹道与星象事件 P0 闭环

## 接管审计与差异

| 项目 | 交接报告描述 | 当前源码核对 | 处理决定 |
|---|---|---|---|
| XP 曲线 | 交接报告称 XP 曲线配置已完成 | `xp_curve_config.json` 使用旧多项式，并把 Lv3–Lv10 固定为与 V2.2 公式不同的门槛 | 依据 `GAMEPLAY_REQUIREMENTS_V2_2.md` §4.3，改为 `max(8, ceil(6 + 3.5 × (level - 1) + 0.22 × (level - 1)^1.45))`，保留 Lv2 明确门槛 8。`ConfigLoader` 仍兼容旧多项式输入 |
| XP 拾取 | 交接报告确认缺少 XP 系统 | `EnemySystem` 生成并磁吸 XP 宝石，但没有接触领取或拾取事件 | 增加幂等拾取和 `xp_gem_collected` 事件，由 XP 系统累计经验 |
| 升级与选卡 | 交接报告确认没有升级事件和三选一闭环 | `SkillSystem.drawCards()` 和卡池存在，没有提交所选卡的入口 | 通过薄适配层串联升级事件、`SkillSystem` 卡片提交和 `ModalController` |
| 商店经验罐 | 配置定义经验罐奖励 20 XP | `ShopController` 把 XP 写入 `RewardTransaction` 的 XP 货币余额，没有接入等级经验 | 改为发出可幂等处理的 XP 请求事件 |
| 模态与死亡 | 交接报告确认 `ModalController` 和死亡优先级清理能力已存在 | `ModalController` 可共享 `GameRuntime.modals`，`StarEventController` 识别 `levelup` | 使用现有队列和 `levelup` 模态类型，死亡时清除升级弹窗及待处理选择 |

## 开发顺序与验收标准

| 优先级 | 目标与文件范围 | 前置依赖与步骤 | 测试标准 | 完成标准 |
|---|---|---|---|---|
| P0 当前 | XP 宝石拾取、经验累计、升级、三选一和商店 XP。范围包括 `EnemySystem`、`ConfigLoader`、`ShopController`、`SkillSystem`、新增 XP 系统、相关测试及本记录 | 复用 `EventBus`、`ModalController`、`RewardTransaction` 和现有卡池。先同步权威曲线，再建立拾取与 XP 事件，再接入选择、模态队列和死亡清理 | 覆盖曲线 Lv1、2、3、10、20，拾取去重，经验溢出连续升级，候选校验，补给券上限，商店跨周期幂等，死亡清理；运行 `npm test` 和 TypeScript 检查 | XP 来源只结算一次，溢出经验保留，逐次完成升级选择，所有 XP 奖励进入 XP 系统，测试和类型检查通过 |
| P0 后续 | 弹道与技能攻击执行。范围为 `ProjectileSystem`、战斗实体、技能配置适配和相关测试 | XP 闭环后，先核对 12 个基础技能与 12 个融合技能的行为配置，再实现调度、冷却、碰撞和生命周期 | 覆盖行为类型、冷却、目标、穿透、范围效果、融合独立计时和重复伤害保护 | 配置中的关键攻击行为在纯逻辑测试中得到验证 |
| P0 后续 | 五种星象事件战斗效果。范围为事件控制器及其战斗、刷怪适配 | 复用现有 `event_start` / `event_end`，各效果通过可移除状态实现 | 覆盖启动、结束、重复启动和中断恢复 | 五种效果能启停且不会残留或重复叠加 |
| P0 后续 | `GameEntry` / `GameFacade` | XP、弹道和星象系统可被统一协调后再接入 Cocos 生命周期 | 启动、更新、销毁、完整核心闭环的自动化验证 | 新入口组织核心循环，旧版 `V12Prototype.ts` 继续保留 |
| P1 | UI 与场景整合，依据 `02_UI_UX交互规格.md` 和 `M0.scene` | 核心入口和控制器接口稳定后，逐步建设可交互 HUD 与模态 UI | 编辑器场景、布局、输入、资源引用和模块交互验证 | 可在 Cocos Creator 中运行基础主流程，未验证项目明确标注 |
| P2 | 抖音生命周期、云存档、可信日期和长期成长遗留项 | 核对对应官方 API 与存档兼容方式 | 平台降级、离线、并发保存及迁移测试 | 平台行为按目标环境验证，云存档不覆盖有效本地数据 |
| P3 | 对象池、性能、构建、真机和完整验收 | 玩法和平台模块稳定 | 构建、包体、性能采样、20 分钟长局和流程验收 | 未执行的编辑器、真机或平台测试如实列为未验证 |

## 本次进度

### 已完成

- 重新运行基线测试，`npm test` 为 115 passed、0 failed。
- 重新运行 `npx tsc -p tsconfig.test.json --noEmit`，通过。
- 确认工作区已有 `ConfigLoader.ts` 未提交改动，内容为增加 V2.2 XP 公式类型和校验。本次在该改动基础上完成并验证，不覆盖其他文件。
- 确认 `V12Prototype.ts` 保留，当前任务不修改该文件。

### 本轮实现与验证

- 完成 XP 系统对 `xp_gem_collected` 与 `xp_requested` 的幂等结算，按配置累计经验、跨级保留溢出，并将多次升级逐一排入现有模态队列。
- 升级选择接入现有 `SkillSystem` 卡池。提交时要求卡片字段与当前展示候选一致，并使用模态内的规范候选执行，避免同 ID 篡改卡片字段后被接受。
- XP 宝石拾取、商店经验罐和死亡清理接入现有事件、商店及模态流程，补给券达到上限时继续生成技能候选。
- 测试编译目录使用 `GameProject/.test-output`。
- `npm test` 通过，123 passed、0 failed。覆盖曲线 Lv1、Lv2、Lv3、Lv10、Lv20，拾取及商店经验幂等、跨级溢出、候选卡校验、补给券上限和死亡清理。
- `npx tsc -p tsconfig.test.json --noEmit` 通过。

### 遗留与未验证

- Cocos Creator 编辑器场景、抖音构建与真机运行不属于本轮 XP 纯逻辑测试范围，完成代码后仍需单独验证。
- XP 与等级的结算保存需要在后续 `GameEntry`/结算流程接入时验证。

### 下一项工作

ProjectileSystem P0 验证通过后，继续按总指令核对并实现五种星象事件战斗效果。

### ProjectileSystem P0 闭环

- 按既有技能配置实现纯逻辑弹道调度，覆盖基础技能与融合技能独立冷却、目标合法性、弹道速度与寿命、穿透去重、double/triple、bounce/chain、显式范围脉冲，以及击杀后的 XP 宝石和星屑掉落。
- 补充 ProjectileSystem 自动化测试并纳入统一 `npm test` 入口。测试编译产物放在 `GameProject/.test-output`，已加入忽略规则。
- 修正测试夹具的生命周期时序，使其只生成一发弹道并实际验证寿命到期。
- `npm test` 通过，133 passed、0 failed。`npx tsc -p tsconfig.test.json --noEmit` 通过。
- 当前验证为纯逻辑单元测试，Cocos 场景表现和运行时视觉效果仍待编辑器集成阶段验证。

### StarEventCombatAdapter P0 闭环

- 新增 `StarEventCombatAdapter` 薄适配层，复用现有 `EnemySystem`、`CombatStatService`、`PlayerController`、`SkillSystem` 和 `ModalController`。
- 萤火丰饶接入击杀 XP 倍率与周期额外 XP。双子猎场生成带来源标记的精英敌人。糖霜风暴通过属性贡献降低玩家移速 10%，事件结束后由属性服务恢复。
- 月陨流星按 2 秒周期发出预警，预警时间为 0.9 秒，造成可配置默认值 20 的伤害，并限制同屏活动落星数量。跨时间跳跃时将预警窗口顺延，避免首次观察时立即造成伤害。
- 星潮突袭接入刷怪倍率、冲锋敌人、额外 XP 和结束后的三选一宝箱。候选卡复用 `SkillSystem.drawCards()`，提交时复用 `SkillSystem.submitCard()`，并对候选校验、超时和重复提交保持幂等。
- 事件结束和玩家死亡会清理来源敌人、XP 倍率、刷怪倍率、属性贡献与未结算落星。`event_end` 先于 `event_completed` 到达时仍可正常生成星潮宝箱。
- 事件数值依据权威配置。糖霜风暴采用玩家移速 `×0.9`。配置没有单独月陨伤害字段，因此适配层默认伤害为 20。配置没有明确星潮额外 XP 字段，因此适配层默认额外 XP 为 4。
- 测试新增 Boss UID 去重、事件冻结与取消幂等、来源敌人清理、刷怪与 XP 上限、五种事件效果、流星预警窗口、同屏上限和星潮宝箱幂等。当前 `npm test` 通过，143 passed、0 failed。`npx tsc -p tsconfig.test.json --noEmit` 通过，`git diff --check` 无错误。

### 遗留与未验证

- Cocos Creator 编辑器场景、抖音构建、真机运行和性能采样仍未执行。
- 星象适配层已完成纯逻辑调用链接入，仍需在 `GameEntry`/`GameFacade` 接入真实帧循环后验证场景内表现、预警可见性和长期运行稳定性。
