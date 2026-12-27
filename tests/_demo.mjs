/** The silent demo song has no button in the app. This starts it once the start page is up; used like the button it replaced. */
export const demo = (page) => {
  const ready = (o = {}) => page.getByRole('button', { name: /^Follow this (PC|Mac)$/ }).waitFor({ timeout: o.timeout ?? 30000 })
  return { waitFor: ready, click: async (o) => { await ready(o); await page.evaluate(() => dispatchEvent(new Event('hibiq-demo'))) } }
}
