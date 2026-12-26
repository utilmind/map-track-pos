import { existsSync } from 'node:fs'
import { chromium } from 'playwright-core'

export async function launchBrowser(t) {
    const executablePath = process.env.CHROME_PATH || chromium.executablePath()
    try {
        const browser = await chromium.launch((process.env.CHROME_PATH || existsSync(executablePath))
            ? { executablePath }
            : { channel: 'chrome' })
        t.after(() => browser.close())
        return browser
    } catch (error) {
        if (process.env.npm_lifecycle_event === 'test' && !process.env.CHROME_PATH &&
            /distribution .* is not found|executable doesn't exist/i.test(error.message)) {
            return t.skip('Install Chrome or set CHROME_PATH to run the browser checks')
        }
        throw error
    }
}
