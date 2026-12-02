import { supabase } from './supabaseClient.js'

const form = document.getElementById('reset-password-form')
const message = document.getElementById('message')
const passwordInput = document.getElementById('password')
const confirmInput = document.getElementById('confirm-password')

const meetsRequirements = (value) =>
    value.length >= 8 && /[A-Z]/.test(value) && /[a-z]/.test(value) &&
    /[0-9]/.test(value) && /[^A-Za-z0-9]/.test(value)

form.addEventListener('submit', async (event) => {
    event.preventDefault()
    const password = passwordInput.value
    if (!meetsRequirements(password)) {
        message.textContent = 'Use 8 or more characters with upper and lowercase letters, a number and a special character.'
        return
    }
    if (password !== confirmInput.value) {
        message.textContent = 'Passwords do not match.'
        return
    }

    const button = form.querySelector('button[type="submit"]')
    button.disabled = true
    const { data: { user }, error: userError } = await supabase.auth.getUser()
    if (userError || !user) {
        message.textContent = 'Your recovery link is invalid or expired. Request another reset link.'
        button.disabled = false
        return
    }

    const { error } = await supabase.auth.updateUser({ password })
    if (error) {
        console.error('Password update failed:', error)
        message.textContent = 'Unable to update password. Request a new reset link if necessary.'
        button.disabled = false
        return
    }

    await supabase.auth.signOut()
    form.reset()
    message.textContent = 'Password updated. Return to Sign In with your new password.'
    button.disabled = true
})
