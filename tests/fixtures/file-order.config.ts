// tests/file-order.test.ts 用：照 NK_FILE_ORDER 的順序、在同一個 worker 依序跑指定的測試檔（其他設定和 vitest.config.ts 一樣）
import { mergeConfig } from 'vitest/config';
import type { TestSpecification } from 'vitest/node';
import base from '../../vitest.config';

const order = (process.env.NK_FILE_ORDER ?? '').split(',');
const rank = (spec: TestSpecification) => order.findIndex((name) => spec.moduleId.endsWith(`/tests/${name}.test.ts`));

class FixedOrder {
  async shard(files: TestSpecification[]) {
    return files;
  }
  async sort(files: TestSpecification[]) {
    return [...files].sort((a, b) => rank(a) - rank(b));
  }
}

export default mergeConfig(base, { test: { maxWorkers: 1, sequence: { sequencer: FixedOrder } } });
