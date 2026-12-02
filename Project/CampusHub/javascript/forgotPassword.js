import { supabase } from './supabaseClient.js'

const form = document.getElementById('forgot-password-form')
const emailInput = document.getElementById('email')
const message = document.getElementById('message')

form.addEventListener('submit', async (event) => {
    event.preventDefault()
    const email = emailInput.value.trim().toLowerCase()
    if (!email.endsWith('@students.apsu.edu')) {
        message.textContent = 'Enter a valid APSU student email.'
        return
    }

    const button = form.querySelector('button[type="submit"]')
    button.disabled = true
    message.textContent = ''

    const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/Project/CampusHub/html/reset-password.html`
    })
    button.disabled = false

    if (error) {
        console.error('Password recovery error:', error)
        message.textContent = 'Unable to send the link right now. Please try again.'
        return
    }
    // Do not reveal whether this email belongs to an account.
    message.textContent = 'If the account exists, password reset instructions will arrive by email.'
})
