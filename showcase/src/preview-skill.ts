// Copyright (c) 2026 lenhonbp <lenhonbp@gmail.com> — MIT
export interface PreviewSkill {
  init(heading: number): Promise<void>;
  start(heading: number): Promise<void>;
  stop(): void;
  destroy(): void | Promise<void>;
}
