import { defineConfig } from 'eslint/config'
import nextCoreWebVitals from 'eslint-config-next/core-web-vitals'

// ESLint 9 flat config (vervangt .eslintrc.json; `next lint` bestaat niet meer in Next.js 16).
export default defineConfig([
  {
    extends: [...nextCoreWebVitals],
    linterOptions: {
      // Zelfde gedrag als ESLint 8: overbodige eslint-disable-commentaren niet melden
      reportUnusedDisableDirectives: 'off',
    },
    rules: {
      '@next/next/no-img-element': 'off',
      // eslint-plugin-react-hooks 7 (meegeleverd met Next 16) voegt regels voor de React Compiler toe.
      // Het CRM gebruikt de React Compiler niet; deze patronen werken en worden bewust niet herschreven.
      'react-hooks/globals': 'off',
      'react-hooks/immutability': 'off',
      'react-hooks/purity': 'off',
      'react-hooks/refs': 'off',
      'react-hooks/set-state-in-effect': 'off',
    },
  },
])
