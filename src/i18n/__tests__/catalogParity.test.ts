import { expect, test } from 'vitest';
import { en } from '../en';
import { es } from '../es';
import type { MessageKey } from '../types';

// Document why English fallback is intentional next to each exception.
const allowEnglish = new Set<MessageKey>([]);
const brandNames = new Set<MessageKey>(['footer.github']);

function placeholders(template: string) {
  // Keep the placeholder grammar in sync with interpolate() in translate.ts.
  return [...new Set(Array.from(template.matchAll(/\{(\w+)\}/g), m => m[1]))].sort();
}

test('the Spanish catalog preserves English keys, plural forms and placeholders', () => {
  const differences: string[] = [];

  for (const key of Object.keys(en) as MessageKey[]) {
    const translation = es[key];
    if (translation === undefined) {
      if (!allowEnglish.has(key)) differences.push(`${key}: missing in es`);
      continue;
    }
    if (translation === en[key] && !brandNames.has(key) && !allowEnglish.has(key)) {
      differences.push(`${key}: unchanged English text`);
    }

    const source = en[key].split('|');
    const target = translation.split('|');
    if (source.length !== target.length) {
      differences.push(`${key}: expected ${source.length} forms, got ${target.length}`);
      continue;
    }

    // A count in the plural cannot make up for one missing in the singular.
    source.forEach((form, index) => {
      const label = source.length === 1 ? key : `${key} (form ${index + 1})`;
      if (!target[index].trim()) differences.push(`${label}: empty translation`);
      const expected = placeholders(form).join(', ');
      const actual = placeholders(target[index]).join(', ');
      if (expected !== actual) {
        differences.push(`${label}: expected placeholders [${expected}], got [${actual}]`);
      }
    });
  }

  for (const key of Object.keys(es)) {
    if (!Object.prototype.hasOwnProperty.call(en, key)) differences.push(`${key}: missing in en`);
  }

  expect(differences).toEqual([]);
});
