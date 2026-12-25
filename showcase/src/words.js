// Copyright (c) 2026 Le Nhon Studio — MIT
// What the page says of an effect, the same whether the build writes it or the script does.
export const GRADES = [['ultimate', 'Ultimate'], ['combo', 'Combo'], ['heavy', 'Heavy'], ['light', 'Normal']];
export const gradeOf = id => GRADES.find(g => g[0] === id)[1];
export const factsOf = c => `${gradeOf(c.grade)}, ${c.seconds.toFixed(1)} s`;
export const waysOf = c => (c.turns.length > 1 ? ', 8 directions' : '');
export const sizeOf = c => `, ${(c.bytes / 1e6).toFixed(1)} MB`;
