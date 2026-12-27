// @ts-expect-error the library ships no types
import { configureTextBuilder } from 'troika-three-text'

// its worker is built with eval, which the app's security policy blocks; lines are short, so laying
// them out on the page costs almost nothing
configureTextBuilder({ useWorker: false })
