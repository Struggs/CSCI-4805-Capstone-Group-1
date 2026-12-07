import { supabase } from './supabaseClient.js'
import { openStudentProfile } from './profileutils.js'

// Set up student discovery once for the whole dashboard.
export function initializeDashboardSearch() {
    const input = document.getElementById('dashboard-search')
    const results = document.getElementById('search-results')
    if (!input || !results) return

    let timerId
    let requestNumber = 0

    input.addEventListener('input', () => {
        clearTimeout(timerId)
        const searchText = input.value.trim()
        const currentRequest = ++requestNumber

        results.replaceChildren()
        results.hidden = true
        if (searchText.length < 2) return

        // Wait for the student to stop typing before querying Supabase.
        timerId = setTimeout(async () => {
            // Escape special LIKE characters so the query remains literal.
            const safeSearchText = searchText.replace(/[\\%_]/g, '\\$&')
            const { data, error } = await supabase
                .from('profiles')
                .select('id, name, major')
                .ilike('name', `%${safeSearchText}%`)
                .order('name', { ascending: true })
                .limit(8)

            // Ignore older responses when a newer search has started.
            if (currentRequest !== requestNumber) return

            results.replaceChildren()
            results.hidden = false
            if (error) {
                const note = document.createElement('p')
                note.className = 'search-result-note'
                note.textContent = 'Search is unavailable. Please try again.'
                results.append(note)
                return
            }
            if (!data?.length) {
                const note = document.createElement('p')
                note.className = 'search-result-note'
                note.textContent = 'No students found.'
                results.append(note)
                return
            }

            for (const student of data) {
                const button = document.createElement('button')
                button.type = 'button'
                button.className = 'search-result-button'
                button.textContent = student.major
                    ? `${student.name} — ${student.major}`
                    : student.name || 'Student'
                button.addEventListener('click', () => {
                    results.hidden = true
                    input.value = ''
                    openStudentProfile(student.id)
                })
                results.append(button)
            }
        }, 300)
    })

    input.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') {
            results.hidden = true
            input.blur()
        }
    })
    document.addEventListener('click', (event) => {
        if (!event.target.closest('.header-search')) results.hidden = true
    })
}
