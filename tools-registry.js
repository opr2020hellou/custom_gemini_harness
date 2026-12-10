import { mkdir, readFile, writeFile, unlink, readdir } from 'node:fs/promises'
import { dirname, resolve, relative, isAbsolute } from 'node:path'

const WORKSPACE_DIR = resolve(process.cwd(), 'workspace')

function resolveSafePath(targetPath, allowRoot = false) {
    const fullPath = resolve(WORKSPACE_DIR, targetPath)
    const rel = relative(WORKSPACE_DIR, fullPath)

    if (rel.startsWith('..') || isAbsolute(rel) || (!allowRoot && rel === '')) {
        throw new Error(`Access denied: path "${targetPath}" is outside workspace`)
    }

    return fullPath
}

export const toolsRegistry = {
    list_files: {
        meta: {
            type: 'function',
            name: 'list_files',
            description: 'List all files and folders inside the workspace directory',
            parameters: {
                type: 'object',
                properties: {
                    dir: {
                        type: 'string',
                        description: 'Subdirectory relative to workspace (leave empty or "." for root)'
                    }
                }
            }
        },
        async execute({ dir = '' } = {}) {
            const safePath = resolveSafePath(dir, true)
            await mkdir(WORKSPACE_DIR, { recursive: true })
            const entries = await readdir(safePath, { recursive: true, withFileTypes: true })

            const files = entries
              .filter((entry) => entry.isFile())
              .map((entry) => {
                  const parent = entry.parentPath || entry.path || safePath
                  return relative(WORKSPACE_DIR, resolve(parent, entry.name))
              })

            return files.length > 0 ? files.join('\n') : 'Workspace is empty'
        }
    },
    read_file: {
        meta: {
            type: 'function',
            name: 'read_file',
            description: 'Read a text file from the workspace and return its content',
            parameters: {
                type: 'object',
                properties: {
                    path: { type: 'string', description: 'File path relative to the workspace directory' },
                },
                required: ['path']
            }
        },
        execute({ path }) {
            const safePath = resolveSafePath(path)
            return readFile(safePath, 'utf8')
        }
    },
    write_file: {
        meta: {
            type: 'function',
            name: 'write_file',
            description: 'Create a file or fully overwrite it inside the workspace. Missing directories are created automatically.',
            parameters: {
                type: 'object',
                properties: {
                    path: { type: 'string', description: 'File path relative to the workspace directory' },
                    content: { type: 'string', description: 'Full file contents' },
                },
                required: ['path', 'content']
            }
        },
        async execute({ path, content }) {
            const safePath = resolveSafePath(path)
            await mkdir(dirname(safePath), { recursive: true })
            await writeFile(safePath, content)
            return `File ${path} written to workspace`
        }
    },
    delete_file: {
        meta: {
            type: 'function',
            name: 'delete_file',
            description: 'Delete a file inside the workspace',
            parameters: {
                type: 'object',
                properties: {
                    path: { type: 'string', description: 'File path relative to the workspace directory' },
                },
                required: ['path']
            }
        },
        async execute({ path }) {
            const safePath = resolveSafePath(path)
            await unlink(safePath)
            return `File ${path} deleted from workspace`
        }
    },
    web_search: {
        meta: {
            type: 'function',
            name: 'web_search',
            description: 'Search the web for up-to-date information, weather, exchange rates, news, or facts. Returns an answer and source URLs.',
            parameters: {
                type: 'object',
                properties: {
                    query: {
                        type: 'string',
                        description: 'Search query in natural language or keywords'
                    },
                },
                required: ['query']
            }
        },
        async execute({ query }) {
            const apiKey = process.env.TAVILY_API_KEY
            if (!apiKey) {
                throw new Error('TAVILY_API_KEY is not set in .env')
            }

            const TAVILY_ENDPOINT = 'https://api.tavily.com/search'

            const res = await fetch(TAVILY_ENDPOINT, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${apiKey}`
                },
                body: JSON.stringify({
                    query,
                    search_depth: 'basic',
                    include_answer: true,
                    max_results: 4,
                }),
                signal: AbortSignal.timeout(15_000), // 15 секунд на ответ Tavily
            })

            if (!res.ok) {
                throw new Error(`Tavily API error ${res.status}: ${await res.text()}`)
            }

            const data = await res.json()
            const sources = (data.results || [])
              .map((r) => `- ${r.title} (${r.url}): ${r.content}`)
              .join('\n')

            return [
                data.answer ? `Ответ: ${data.answer}` : '',
                sources ? `Источники:\n${sources}` : ''
            ].filter(Boolean).join('\n\n') || 'Ничего не найдено'
        }
    },
    fetch_page: {
        meta: {
            type: 'function',
            name: 'fetch_page',
            description: 'Fetch and extract readable plain text from a specific webpage URL (useful for reading exact exchange rates or articles found in search).',
            parameters: {
                type: 'object',
                properties: {
                    url: {
                        type: 'string',
                        description: 'Full URL starting with http:// or https://'
                    }
                },
                required: ['url']
            }
        },
        async execute({ url }) {
            const res = await fetch(url, {
                headers: {
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
                },
                signal: AbortSignal.timeout(10_000),
            })

            if (!res.ok) {
                throw new Error(`Failed to fetch ${url}: ${res.status}`)
            }

            const html = await res.text()
            const cleanText = html
              .replace(/<script[\s\S]*?<\/script>/gi, ' ')
              .replace(/<style[\s\S]*?<\/style>/gi, ' ')
              .replace(/<[^>]+>/g, ' ')
              .replace(/\s+/g, ' ')
              .trim()

            return cleanText.slice(0, 12000) || 'Empty page content'
        }
    }
}
