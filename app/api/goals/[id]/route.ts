import { Prisma } from '@prisma/client'
import { requireAdmin } from '@/lib/guards'
import { goalFromBody } from '@/lib/goalInput'
import { prisma } from '@/lib/prisma'

/** Edit a goal in place. createdAt stays, so the race plan keeps its start. */
export async function PATCH(
  request: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const { error } = await requireAdmin()
  if (error) return error

  const { id } = await ctx.params
  const input = goalFromBody(await request.json().catch(() => null))
  if ('error' in input) return Response.json({ error: input.error }, { status: 400 })

  try {
    return Response.json(await prisma.raceGoal.update({ where: { id }, data: input.goal }))
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025') {
      return Response.json({ error: 'Goal not found' }, { status: 404 })
    }
    throw err
  }
}

export async function DELETE(
  _request: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const { error } = await requireAdmin()
  if (error) return error

  const { id } = await ctx.params
  try {
    await prisma.raceGoal.delete({ where: { id } })
  } catch {
    return Response.json({ error: 'Goal not found' }, { status: 404 })
  }
  return Response.json({ ok: true })
}
