import { createInterface } from 'node:readline'
import { agent } from './agent.js'

const rl = createInterface({
    input: process.stdin,
    output: process.stdout,
    prompt: '🧑 › '
})

let isThinking = false

rl.prompt()

rl.on('line', async (line) => {
    // Игнорируем случайные нажатия Enter, пока модель отвечает
    if (isThinking) return

    const message = line.trim()
    if (!message) {
        rl.prompt()
        return
    }

    isThinking = true
    rl.pause() // Блокируем обработку новых строк на время запроса
    console.log('⏳ Думаю...')

    try {
        const answer = await agent.run(message)
        console.log(`\n🤖 › ${answer}\n`)
    } catch (err) {
        console.error(`\n❌ Ошибка: ${err.message}\n`)
    } finally {
        isThinking = false
        rl.resume()
        rl.prompt() // Возвращаем приглашение строго после получения ответа
    }
})
