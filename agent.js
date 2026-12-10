import { aiAdapter } from './ai-adapter.js'
import { memoryRepository } from './memory-repository.js'
import { toolsRegistry } from './tools-registry.js'

const MAX_STEPS = 10
const MAX_TOOL_FAILURES = 2

function formatToolError(err) {
    if (err?.name === 'TimeoutError') {
        return 'Request timed out (превышено время ожидания)'
    }

    const cause = err?.cause
    if (cause) {
        const details = [cause.code, cause.message].filter(Boolean).join(' — ')
        return `${err.message} (${details || String(cause)})`
    }

    return err?.message || String(err)
}

export const agent = {
    async run(prompt) {
        const toolsMeta = Object.values(toolsRegistry).map((tool) => tool.meta)

        const history = await memoryRepository.get()
        // Буфер текущего хода: попадает на диск целиком только после успешного завершения
        //const turnMessages = [prompt]
        const turnMessages = [{ role: 'user', content: prompt }]
        const toolFailures = new Map()

        for (let step = 0; step < MAX_STEPS; step++) {
            const { content, toolsCalls, originalItems } = await aiAdapter.ask(
              [...history, ...turnMessages],
              toolsMeta
            )

            turnMessages.push(...originalItems)

            if (toolsCalls.length === 0) {
                await memoryRepository.save(turnMessages)
                return content
            }

            for (const tool of toolsCalls) {
                console.log(`🔧 [Шаг ${step + 1}] Вызов ${tool.name}:`, tool.args)
                let output

                const failures = toolFailures.get(tool.name) || 0
                if (failures >= MAX_TOOL_FAILURES) {
                    output = `Error: Tool "${tool.name}" is temporarily disabled after ${MAX_TOOL_FAILURES} consecutive failures. Do not call it again; inform the user.`
                    console.log(`⛔ Тул ${tool.name} заблокирован до конца хода (лимит ошибок)`)
                } else {
                    try {
                        if (!toolsRegistry[tool.name]) {
                            throw new Error(`Unknown tool: ${tool.name}`)
                        }
                        output = await toolsRegistry[tool.name].execute(tool.args)
                        toolFailures.set(tool.name, 0)
                    } catch (err) {
                        const errorMessage = formatToolError(err)
                        toolFailures.set(tool.name, failures + 1)
                        console.log(`❌ Ошибка тула ${tool.name}: ${errorMessage}`)
                        output = `Error: ${errorMessage}`
                    }
                }

                turnMessages.push({
                    role: 'tool',
                    name: tool.name,
                    tool_call_id: tool.call_id,
                    content: typeof output === 'string' ? output : JSON.stringify(output)
                })
            }
        }

        // Незавершённый ход на диск не сохраняем, чтобы не ломать структуру диалога
        return 'Limit ❌, try again'
    }
}