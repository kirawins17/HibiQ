// The reports one install has sent, and how far they are.
import { mine } from '../_shared/pest.ts'
import { db } from '../_shared/db.ts'

Deno.serve((req) => mine(req, db))
