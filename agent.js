import {aiAdapter} from "./ai-adapter.js"
import {memoryRepository} from "./memory-repository.js"
import {toolsRegistry} from "./tools-registry.js"

const MAX_STEPS = 10

export const agent = {
    async run(prompt) {
        const toolsMeta = Object.values(toolsRegistry).map((tool) => tool.meta)
        
        // Берём существующую историю и добавляем новый промпт пока только в локальный буфер
        const history = await memoryRepository.get()
        const pendingMessages = [prompt]

        for (let step = 0; step < MAX_STEPS; step++) {
            const {content, toolsCalls, originalItems} = await aiAdapter.ask(
                [...history, ...pendingMessages],
                toolsMeta
            )

            // Запрос к API прошёл успешно — фиксируем накопленные сообщения + ответ модели в память и на диск
            await memoryRepository.save([...pendingMessages, ...originalItems])
            history.push(...pendingMessages, ...originalItems)
            pendingMessages.length = 0

            if (toolsCalls.length === 0) {
                return content
            }

            for (const tool of toolsCalls) {
                let output
                try {
                    output = await toolsRegistry[tool.name].execute(tool.args)
                } catch (err) {
                    output = `Error: ${err.message}`
                }-

                // Складываем результат работы тула в буфер для следующего шага цикла
                pendingMessages.push({
                    role: 'tool',
                    name: tool.name,
                    tool_call_id: tool.call_id,
                    content: typeof output === 'string' ? output : JSON.stringify(output)
                })
            }
        }

        return 'Limit ❌, try again'
    }
}
