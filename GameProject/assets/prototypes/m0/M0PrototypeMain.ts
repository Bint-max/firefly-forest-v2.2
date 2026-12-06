import { _decorator } from 'cc';
import { V22MainApp } from '../../scripts/cocos_v22/V22MainApp';

const { ccclass } = _decorator;

/**
 * V2.2 正式主入口组件（沿用 M0.scene 既有组件类名与 UUID，直接启动全新梦幻手绘绘本风 V22MainApp）。
 */
@ccclass('M0PrototypeMain')
export class M0PrototypeMain extends V22MainApp {}
