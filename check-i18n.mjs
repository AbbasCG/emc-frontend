
import fs from 'node:fs'

function flatten(obj, prefix = '') {
  return Object.entries(obj).flatMap(([key, value]) => {
    if (key === '__meta') return []

    const path = prefix ? `${prefix}.${key}` : key

    return value !== null &&
      typeof value === 'object' &&
      !Array.isArray(value)
      ? flatten(value, path)
      : [path]
  })
}

const ar = JSON.parse(
  fs.readFileSync('./src/i18n/locales/ar.json', 'utf8'),
)

const en = JSON.parse(
  fs.readFileSync('./src/i18n/locales/en.json', 'utf8'),
)

const arKeys = new Set(flatten(ar))
const enKeys = new Set(flatten(en))

console.log('Missing in English:')
console.log([...arKeys].filter((key) => !enKeys.has(key)))

console.log('\nMissing in Arabic:')
console.log([...enKeys].filter((key) => !arKeys.has(key)))
