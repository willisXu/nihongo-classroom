import type { HomeworkItem, Inline, JaText } from '../data/types';

/** 作業本身的說明（字串的作業就是它本身） */
export const homeworkText = (h: HomeworkItem): Inline => (typeof h === 'string' ? h : h.text);

/** 作業裡的中文說明（說明和自我檢查清單）：測試用來檢查標記、連結 */
export const homeworkInlines = (h: HomeworkItem): Inline[] => (typeof h === 'string' ? [h] : [h.text, ...(h.check ?? [])]);

/** 作業的參考答案（日文）：測試用來檢查讀音、用字 */
export const homeworkAnswers = (h: HomeworkItem): JaText[] => (typeof h === 'string' ? [] : (h.answers ?? []));
