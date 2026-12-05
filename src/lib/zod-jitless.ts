import { z } from 'zod'

// Zod builds parsers with Function unless jitless, and the production CSP blocks eval.
z.config({ jitless: true })
