// Takes one Pest Control report from HibiQ.
import { report } from '../_shared/pest.ts'
import { db, secret } from '../_shared/db.ts'

Deno.serve((req) => report(req, db, secret))
