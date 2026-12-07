import { supabase } from './supabaseClient.js';

// Private Messaging - Section 10
export function initializeMessages() {
    const conversationList = document.getElementById("conversation-list");
    const messageForm = document.getElementById("message-form");

    if (!conversationList || !messageForm) return;
    if (messageForm.dataset.initialized === "true") return;

    messageForm.dataset.initialized = "true";

    const currentChatTitle = document.querySelector("#current-chat h2");
    const messageHistory = document.getElementById("message-history");
    const messageInput = document.getElementById("message-input");
    const newConversationButton = document.getElementById("new-conversation-button");
    const studentSelect = document.getElementById("student-select");

    let selectedConversation = null;
    let availableStudents = [];
    let creatingConversation = false;
    let loadingStudents = false;
    let sendingMessage = false;
    let messageLoadId = 0;

    // Student search
    const studentSearch = document.createElement("input");
    studentSearch.type = "search";
    studentSearch.id = "student-search";
    studentSearch.placeholder = "Search students by name...";
    studentSearch.setAttribute("aria-label", "Search students by name");
    studentSearch.autocomplete = "off";
    studentSearch.hidden = true;

    const studentResults = document.createElement("div");
    studentResults.id = "student-search-results";
    studentResults.hidden = true;

    studentSelect.hidden = true;
    studentSelect.after(studentSearch, studentResults);

    function closeStudentSearch() {
        studentSelect.hidden = true;
        studentSelect.value = "";
        studentSearch.hidden = true;
        studentSearch.value = "";
        studentResults.hidden = true;
        studentResults.replaceChildren();
    }

    function displayStudentResults() {
        const searchText = studentSearch.value.trim().toLowerCase();

        studentResults.replaceChildren();

        if (!searchText) return;

        const matchingStudents = availableStudents.filter(student =>
            (student.name || "").toLowerCase().includes(searchText)
        );

        if (matchingStudents.length === 0) {
            studentResults.textContent = "No students found.";
            return;
        }

        for (const student of matchingStudents) {
            const result = document.createElement("button");
            result.type = "button";
            result.textContent = student.name || "Unknown student";

            result.addEventListener("click", function () {
                if (creatingConversation) return;

                studentSelect.value = student.id;
                studentSelect.dispatchEvent(new Event("change"));
            });

            studentResults.appendChild(result);
        }
    }

    studentSearch.addEventListener("input", displayStudentResults);

    // Loads students for a new conversation
    newConversationButton.addEventListener("click", async function () {
        if (loadingStudents || creatingConversation) return;

        clearMessageError();

        if (!studentSearch.hidden) {
            closeStudentSearch();
            return;
        }

        loadingStudents = true;

        try {
            const { data: { user }, error: authError } =
                await supabase.auth.getUser();

            if (authError || !user) {
                showMessageError("Please log in first.");
                return;
            }

            const { data: students, error } = await supabase
                .from("profiles")
                .select("id, name")
                .neq("id", user.id)
                .order("name");

            if (error) {
                console.error("Unable to load students:", error);
                showMessageError("Unable to load students.");
                return;
            }

            availableStudents = students || [];

            studentSelect.innerHTML =
                '<option value="">Select a student</option>';

            for (const student of availableStudents) {
                const option = document.createElement("option");
                option.value = student.id;
                option.textContent = student.name || "Unknown student";
                studentSelect.appendChild(option);
            }

            studentSearch.hidden = false;
            studentResults.hidden = false;
            studentSearch.value = "";
            studentResults.replaceChildren();
            studentSearch.focus();

        } finally {
            loadingStudents = false;
        }
    });

    // Creates or opens a conversation
    studentSelect.addEventListener("change", async function () {
        const otherUserId = studentSelect.value;

        if (!otherUserId || creatingConversation) return;

        creatingConversation = true;
        clearMessageError();

        try {
            const { data: { user }, error: authError } =
                await supabase.auth.getUser();

            if (authError || !user) {
                showMessageError("Please log in first.");
                return;
            }

            const { data: existing, error: lookupError } = await supabase
                .from("conversations")
                .select("id, user1_id, user2_id")
                .or(`user1_id.eq.${user.id},user2_id.eq.${user.id}`);

            if (lookupError) {
                console.error("Unable to check conversations:", lookupError);
                showMessageError("Unable to check conversations.");
                return;
            }

            let chat = (existing || []).find(conversation =>
                (conversation.user1_id === user.id &&
                    conversation.user2_id === otherUserId) ||
                (conversation.user2_id === user.id &&
                    conversation.user1_id === otherUserId)
            );

            if (!chat) {
                const { data: created, error } = await supabase
                    .from("conversations")
                    .insert({
                        user1_id: user.id,
                        user2_id: otherUserId
                    })
                    .select("id, user1_id, user2_id")
                    .single();

                if (error) {
                    console.error("Unable to create conversation:", error);
                    showMessageError("Unable to create conversation.");
                    return;
                }

                chat = created;
            }

            const student = availableStudents.find(
                student => student.id === otherUserId
            );

            let chatElement = conversationList.querySelector(
                `[data-conversation-id="${chat.id}"]`
            );

            // Only creates the selected conversation card
            if (!chatElement) {
                const { data: latestMessage } = await supabase
                    .from("messages")
                    .select("message_text, created_at")
                    .eq("conversation_id", chat.id)
                    .order("created_at", { ascending: false })
                    .limit(1)
                    .maybeSingle();

                chatElement = createConversationCard(
                    chat.id,
                    student?.name || "Unknown student",
                    latestMessage
                );
            }

            closeStudentSearch();

            moveConversationToTop(chatElement);

            await openConversation(chatElement);

        } finally {
            creatingConversation = false;
        }
    });

    function moveConversationToTop(conversation) {
        const firstConversation =
            conversationList.querySelector(".conversation");

        if (firstConversation && firstConversation !== conversation) {
            firstConversation.before(conversation);
        } else if (!firstConversation) {
            conversationList.appendChild(conversation);
        }
    }

    // Formats the conversation timestamp
    function formatConversationTime(createdAt) {
        if (!createdAt) return "";

        const messageDate = new Date(createdAt);
        const today = new Date();
        const yesterday = new Date(today);

        yesterday.setDate(today.getDate() - 1);

        if (messageDate.toDateString() === today.toDateString()) {
            return messageDate.toLocaleTimeString([], {
                hour: "numeric",
                minute: "2-digit"
            });
        }

        if (messageDate.toDateString() === yesterday.toDateString()) {
            return "Yesterday";
        }

        return messageDate.toLocaleDateString([], {
            month: "short",
            day: "numeric",
            year: messageDate.getFullYear() !== today.getFullYear()
                ? "numeric"
                : undefined
        });
    }

    // Creates an individual conversation card
    function createConversationCard(chatId, studentName, latestMessage) {
        const conversation = document.createElement("div");
        conversation.classList.add("conversation");
        conversation.dataset.conversationId = chatId;

        const name = document.createElement("h3");
        name.textContent = studentName;

        const preview = document.createElement("p");
        preview.textContent =
            latestMessage?.message_text || "No messages yet";

        const previewTime = document.createElement("span");
        previewTime.classList.add("conversation-time");
        previewTime.textContent =
            formatConversationTime(latestMessage?.created_at);

        conversation.appendChild(name);
        conversation.appendChild(preview);
        conversation.appendChild(previewTime);

        conversation.addEventListener("click", function () {
            openConversation(conversation);
        });

        return conversation;
    }

    // Opens and highlights the selected conversation
    async function openConversation(conversation) {
        conversationList.querySelectorAll(".conversation")
            .forEach(chat => chat.classList.remove("active"));

        conversation.classList.add("active");

        selectedConversation = conversation;

        currentChatTitle.textContent =
            conversation.querySelector("h3").textContent;

        clearMessageError();

        messageInput.disabled = false;
        messageInput.placeholder = "Type a message...";

        await loadMessages(conversation.dataset.conversationId);

        if (selectedConversation === conversation) {
            messageInput.focus();
        }
    }

    // Loads existing conversations together
    async function loadConversations() {
        const { data: { user }, error: authError } =
            await supabase.auth.getUser();

        if (authError || !user) {
            showMessageError("Please log in to view conversations.");
            return;
        }

        const { data, error } = await supabase
            .from("conversations")
            .select("id, user1_id, user2_id")
            .or(`user1_id.eq.${user.id},user2_id.eq.${user.id}`);

        if (error) {
            console.error("Error loading conversations:", error);
            showMessageError("Unable to load conversations.");
            return;
        }

        const conversations = await Promise.all(
            (data || []).map(async function (chat) {
                const otherUserId =
                    chat.user1_id === user.id
                        ? chat.user2_id
                        : chat.user1_id;

                const [profileResult, messageResult] = await Promise.all([
                    supabase
                        .from("profiles")
                        .select("name")
                        .eq("id", otherUserId)
                        .maybeSingle(),

                    supabase
                        .from("messages")
                        .select("message_text, created_at")
                        .eq("conversation_id", chat.id)
                        .order("created_at", { ascending: false })
                        .limit(1)
                        .maybeSingle()
                ]);

                return {
                    id: chat.id,
                    name: profileResult.data?.name || "Unknown student",
                    latestMessage: messageResult.data
                };
            })
        );

        conversations.sort(function (a, b) {
            return new Date(b.latestMessage?.created_at || 0) -
                new Date(a.latestMessage?.created_at || 0);
        });

        const fragment = document.createDocumentFragment();

        for (const chat of conversations) {
            const existingCard = conversationList.querySelector(
                `[data-conversation-id="${chat.id}"]`
            );

            if (!existingCard) {
                fragment.appendChild(
                    createConversationCard(
                        chat.id,
                        chat.name,
                        chat.latestMessage
                    )
                );
            }
        }

        conversationList.appendChild(fragment);
    }

    // Displays a placeholder when there are no messages
    function showEmptyChat(text) {
        messageHistory.replaceChildren();

        const placeholder = document.createElement("div");

        placeholder.style.display = "flex";
        placeholder.style.flexDirection = "column";
        placeholder.style.alignItems = "center";
        placeholder.style.justifyContent = "center";
        placeholder.style.minHeight = "300px";
        placeholder.style.color = "#9ca3af";
        placeholder.style.textAlign = "center";
        placeholder.style.gap = "15px";

        const icon = document.createElement("i");

        icon.className = "fas fa-comment-dots";
        icon.style.fontSize = "42px";
        icon.style.color = "#d1d5db";
        icon.setAttribute("aria-hidden", "true");

        const message = document.createElement("p");

        message.textContent = text;
        message.style.fontSize = "15px";

        placeholder.appendChild(icon);
        placeholder.appendChild(message);

        messageHistory.appendChild(placeholder);
    }

    // Creates a message bubble
    function createMessageBubble(text, createdAt, sent) {
        const messageDiv = document.createElement("div");

        messageDiv.classList.add(
            sent ? "sent-message" : "received-message"
        );

        const paragraph = document.createElement("p");
        paragraph.textContent = text;
        paragraph.style.whiteSpace = "pre-wrap";

        const time = document.createElement("span");
        time.classList.add("message-time");

        time.textContent = new Date(createdAt).toLocaleTimeString([], {
            hour: "numeric",
            minute: "2-digit"
        });

        messageDiv.appendChild(paragraph);
        messageDiv.appendChild(time);

        return messageDiv;
    }

    // Loads messages for the selected conversation
    async function loadMessages(conversationId) {
        const currentLoad = ++messageLoadId;

        messageHistory.replaceChildren();

        const loading = document.createElement("p");
        loading.textContent = "Loading messages...";
        loading.style.color = "#9ca3af";
        loading.style.textAlign = "center";
        loading.style.padding = "20px";

        messageHistory.appendChild(loading);

        const [messageResult, authResult] = await Promise.all([
            supabase
                .from("messages")
                .select("id, sender_id, message_text, created_at")
                .eq("conversation_id", conversationId)
                .order("created_at", { ascending: true }),

            supabase.auth.getUser()
        ]);

        // Prevents older requests from displaying the wrong chat
        if (currentLoad !== messageLoadId) return;

        messageHistory.replaceChildren();

        if (messageResult.error) {
            console.error("Error loading messages:", messageResult.error);
            showEmptyChat("Unable to load messages.");
            showMessageError("Unable to load messages.");
            return;
        }

        const user = authResult.data.user;
        const messages = messageResult.data || [];

        if (messages.length === 0) {
            showEmptyChat("No messages yet. Say hello!");
            return;
        }

        const fragment = document.createDocumentFragment();

        for (const message of messages) {
            fragment.appendChild(
                createMessageBubble(
                    message.message_text,
                    message.created_at,
                    message.sender_id === user?.id
                )
            );
        }

        messageHistory.appendChild(fragment);
        messageHistory.scrollTop = messageHistory.scrollHeight;
    }

    // Initial messaging screen
    messageInput.disabled = true;
    messageInput.placeholder = "Select a conversation first";

    showEmptyChat("Select a conversation to start messaging.");

    loadConversations();

    // Enter sends a message, Shift + Enter creates a new line
    messageInput.addEventListener("keydown", function (event) {
        if (
            event.key === "Enter" &&
            !event.shiftKey &&
            !event.isComposing
        ) {
            event.preventDefault();

            if (
                !sendingMessage &&
                selectedConversation &&
                messageInput.value.trim()
            ) {
                messageForm.requestSubmit();
            }
        }
    });

    // Sends a message
    messageForm.addEventListener("submit", async function (event) {
        event.preventDefault();

        if (sendingMessage) return;

        clearMessageError();

        const messageText = messageInput.value.trim();

        if (!selectedConversation) {
            showMessageError("Please select a conversation first.");
            return;
        }

        if (!messageText) {
            showMessageError("Message cannot be empty.");
            return;
        }

        if (messageText.length > 1000) {
            showMessageError("Message cannot exceed 1000 characters.");
            return;
        }

        const conversation = selectedConversation;
        const conversationId = conversation.dataset.conversationId;

        if (!conversationId) {
            showMessageError("This conversation is not connected to the database.");
            return;
        }

        sendingMessage = true;

        try {
            const { data: { user }, error: authError } =
                await supabase.auth.getUser();

            if (authError || !user) {
                showMessageError("Please log in to send messages.");
                return;
            }

            const { error: sendError } = await supabase
                .from("messages")
                .insert({
                    conversation_id: conversationId,
                    sender_id: user.id,
                    message_text: messageText
                });

            if (sendError) {
                console.error("Message failed:", sendError);
                showMessageError("Unable to send message.");
                return;
            }

            const currentTime = new Date();

            conversation.querySelector("p").textContent = messageText;

            conversation.querySelector("span").textContent =
                formatConversationTime(currentTime);

            moveConversationToTop(conversation);

            if (selectedConversation === conversation) {
                if (messageInput.value.trim() === messageText) {
                    messageInput.value = "";
                }

                await loadMessages(conversationId);

                if (selectedConversation === conversation) {
                    messageInput.focus();
                }
            }

        } finally {
            sendingMessage = false;
        }
    });

    // Displays an error message
    function showMessageError(errorText) {
        let messageError = document.getElementById("message-error");

        if (!messageError) {
            messageError = document.createElement("p");
            messageError.id = "message-error";
            messageForm.appendChild(messageError);
        }

        messageError.textContent = errorText;
    }

    // Clears an old error message
    function clearMessageError() {
        const messageError = document.getElementById("message-error");

        if (messageError) {
            messageError.textContent = "";
        }
    }
}
