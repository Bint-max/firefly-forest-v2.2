import {
    _decorator,
    HorizontalTextAlignment,
    Label,
    profiler,
    UITransform,
    VerticalTextAlignment,
} from 'cc';
import { V12Prototype } from './V12Prototype';

const { ccclass } = _decorator;

@ccclass('M0PrototypeMain')
export class M0PrototypeMain extends V12Prototype {
    protected start(): void {
        super.start();
        profiler.hideStats();

        const width = (this as unknown as { width: number }).width;
        const height = (this as unknown as { height: number }).height;
        const debugLabel = (this as unknown as { debugLabel: Label }).debugLabel;
        const transform = debugLabel.node.getComponent(UITransform);
        if (transform) {
            transform.setAnchorPoint(0, 1);
            transform.setContentSize(620, 72);
        }
        debugLabel.horizontalAlign = HorizontalTextAlignment.LEFT;
        debugLabel.verticalAlign = VerticalTextAlignment.TOP;
        debugLabel.node.setPosition(-width * 0.5 + 24, height * 0.5 - 96, 0);

        // Preview may re-enable its FPS display after component start.
        setTimeout(() => profiler.hideStats(), 500);
    }
}
