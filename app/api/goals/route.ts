import { requireAdmin, requireSession } from '@/lib/guards'
import { goalFromBody } from '@/lib/goalInput'
import { prisma } from '@/lib/prisma'

export async function GET() {
  const { session, error } = await requireSession()
  if (error) return error
  // Race names and dates say where the runner will be; keep them out of the demo.
  if (session.isDemo) return Response.json([])

  const goals = await prisma.raceGoal.findMany({ orderBy: { date: 'asc' } })
  return Response.json(goals)
}

export async function POST(request: Request) {
  const { error } = await requireAdmin()
  if (error) return error

  const input = goalFromBody(await request.json().catch(() => null))
  if ('error' in input) return Response.json({ error: input.error }, { status: 400 })

  const goal = await prisma.raceGoal.create({ data: input.goal })
  return Response.json(goal, { status: 201 })
}
