// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — MIT
export interface PreviewSkill {
  init(heading: number): Promise<void>;
  start(heading: number): Promise<void>;
  stop(): void;
  destroy(): void | Promise<void>;
}
