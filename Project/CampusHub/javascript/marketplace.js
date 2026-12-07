import { supabase } from './supabaseClient.js';

export function initializeMarketplace() {
    const searchInput = document.querySelector(".marketplace-search input");
    const categoryFilter = document.getElementById("category");
    const conditionFilter = document.getElementById("condition");
    const minPriceInput = document.getElementById("min-price");
    const maxPriceInput = document.getElementById("max-price");
    const priceButton = document.getElementById("price-filter-button");
    const priceDropdown = document.querySelector(".price-dropdown");
    const clearButton = document.getElementById("clear-filters");
    const sellButton = document.getElementById("create-listing");
    const listingsGrid = document.getElementById("listings-grid");
    const noListings = document.getElementById("no-listings");
    const viewMoreButton = document.getElementById("view-more-listings");

    const PAGE_SIZE = 6;
    let visibleCount = PAGE_SIZE;
    let currentUserId = null;
    let listings = [];

    // Check who is logged in
    supabase.auth.getUser().then(({ data, error }) => {
        if (error) {
            console.error("Could not get current user:", error);
            return;
        }

        currentUserId = data.user?.id || null;
        displayListings();
    });

    // Gets the seller's actual profile name
    async function sellerName(userId) {
        const { data, error } = await supabase
            .from("profiles")
            .select("name")
            .eq("id", userId)
            .maybeSingle();

        if (error) {
            console.error("Seller profile lookup failed:", error);
        }

        return data?.name || "CampusHub Student";
    }

    async function loadListings() {
        const { data, error } = await supabase
            .from("marketplace_listings")
            .select("*")
            .eq("status", "Available")
            .order("created_at", { ascending: false });

        if (error) {
            console.error("Could not load marketplace listings:", error);
            return [];
        }

        return Promise.all((data || []).map(async function (listing) {
            return {
                ...listing,
                createdAt: new Date(listing.created_at).getTime(),
                seller: await sellerName(listing.seller_id)
            };
        }));
    }

    async function uploadMarketplaceImage(file, userId) {
        if (!file) return null;

        const extension = file.name.split(".").pop().toLowerCase();
        const filePath = `${userId}/marketplace/${crypto.randomUUID()}.${extension}`;

        const { error } = await supabase.storage
            .from("post_Images")
            .upload(filePath, file, {
                contentType: file.type,
                upsert: false
            });

        if (error) {
            console.error("Marketplace image upload failed:", error);
            throw error;
        }

        return filePath;
    }

    // Update a listing that belongs to the logged-in user
    async function updateListing(listing, changes) {
        if (!currentUserId || listing.seller_id !== currentUserId) {
            alert("You can only edit your own listings.");
            return null;
        }

        const { data, error } = await supabase
            .from("marketplace_listings")
            .update(changes)
            .eq("id", listing.id)
            .eq("seller_id", currentUserId)
            .select()
            .single();

        if (error || !data) {
            console.error("Could not update listing:", error);
            alert("Your listing could not be updated.");
            return null;
        }

        listings = listings.map(item =>
            item.id === listing.id
                ? { ...item, ...data }
                : item
        );

        displayListings();
        return data;
    }

    // Delete a listing that belongs to the logged-in user
    async function deleteListing(listing) {
        if (!currentUserId || listing.seller_id !== currentUserId) {
            alert("You can only delete your own listings.");
            return false;
        }

        const { data, error } = await supabase
            .from("marketplace_listings")
            .delete()
            .eq("id", listing.id)
            .eq("seller_id", currentUserId)
            .select("id");

        if (error || !data || data.length === 0) {
            console.error("Could not delete listing:", error);
            alert("Your listing could not be deleted.");
            return false;
        }

        // Delete the listing's image from Storage
        if (listing.image_path) {
            const { error: imageError } = await supabase.storage
                .from("post_Images")
                .remove([listing.image_path]);

            if (imageError) {
                console.error("Could not delete listing image:", imageError);
            }
        }

        listings = listings.filter(item => item.id !== listing.id);
        displayListings();

        return true;
    }

    async function saveListings(newListing) {
        const { data, error } = await supabase
            .from("marketplace_listings")
            .insert({
                seller_id: newListing.seller_id,
                title: newListing.title,
                price: newListing.price,
                category: newListing.category,
                condition: newListing.condition,
                description: newListing.description,
                image_path: newListing.image_path || null,
                status: "Available"
            })
            .select()
            .single();

        if (error) {
            console.error("Could not save marketplace listing:", error);
            return null;
        }

        return data;
    }

    function formatPrice(price) {
        return "$" + Number(price).toFixed(2);
    }

    function formatCondition(condition) {
        const names = {
            "new": "New",
            "like-new": "Used Like New",
            "used": "Used"
        };

        return names[condition] || condition;
    }

    function formatCategory(category) {
        const names = {
            "textbooks": "Textbooks",
            "electronics": "Electronics",
            "dorm-essentials": "Dorm Essentials",
            "clothing": "Clothing",
            "tickets": "Tickets",
            "other": "Other"
        };

        return names[category] || category;
    }

    // Displays the time since the listing was posted
    function timeAgo(timestamp) {
        const seconds = Math.max(
            0,
            Math.floor((Date.now() - timestamp) / 1000)
        );

        if (seconds < 60) return "Just now";

        const minutes = Math.floor(seconds / 60);

        if (minutes < 60) {
            return `Posted ${minutes} minute${minutes === 1 ? "" : "s"} ago`;
        }

        const hours = Math.floor(minutes / 60);

        if (hours < 24) {
            return `Posted ${hours} hour${hours === 1 ? "" : "s"} ago`;
        }

        const days = Math.floor(hours / 24);

        return `Posted ${days} day${days === 1 ? "" : "s"} ago`;
    }

    function makeElement(tag, className, content) {
        const element = document.createElement(tag);

        if (className) {
            element.className = className;
        }

        if (content !== undefined) {
            element.textContent = content;
        }

        return element;
    }

    // Makes HTML filter values match database values
    function normalizeFilter(value) {
        const normalized = String(value || "")
            .toLowerCase()
            .replace(/[\s_-]+/g, "");

        if (normalized === "usedlikenew") {
            return "likenew";
        }

        return normalized;
    }

    // Filter listings based on user's inputs
    function getFilteredListings() {
        const search = searchInput.value.trim().toLowerCase();
        const category = normalizeFilter(categoryFilter.value);
        const condition = normalizeFilter(conditionFilter.value);
        const minPrice = minPriceInput.value;
        const maxPrice = maxPriceInput.value;

        return listings.filter(function (listing) {
            const matchesSearch =
                (listing.title || "").toLowerCase().includes(search) ||
                (listing.description || "").toLowerCase().includes(search);

            const matchesCategory =
                category === "" ||
                category === "all" ||
                category === "allcategories" ||
                normalizeFilter(listing.category) === category;

            const matchesCondition =
                condition === "" ||
                condition === "all" ||
                condition === "allconditions" ||
                normalizeFilter(listing.condition) === condition;

            const matchesMin =
                minPrice === "" ||
                Number(listing.price) >= Number(minPrice);

            const matchesMax =
                maxPrice === "" ||
                Number(listing.price) <= Number(maxPrice);

            return matchesSearch &&
                matchesCategory &&
                matchesCondition &&
                matchesMin &&
                matchesMax;
        });
    }

    function displayListings() {
        const filteredListings = getFilteredListings();
        const visibleListings = filteredListings.slice(0, visibleCount);

        listingsGrid.innerHTML = "";

        visibleListings.forEach(function (listing) {
            const card = document.createElement("div");
            card.className = "listing-card";

            const image = makeElement("div", "listing-image");

            if (listing.image_path) {
                const { data } = supabase.storage
                    .from("post_Images")
                    .getPublicUrl(listing.image_path);

                const img = document.createElement("img");

                img.src = data.publicUrl;
                img.alt = listing.title;
                img.loading = "lazy";
                img.style.width = "100%";
                img.style.height = "100%";
                img.style.objectFit = "cover";

                image.appendChild(img);
            } else {
                image.textContent = "No Image";
            }

            const info = makeElement("div", "listing-info");
            const title = makeElement("h3", "", listing.title);

            const price = makeElement(
                "p",
                "listing-price",
                formatPrice(listing.price)
            );

            const condition = makeElement(
                "p",
                "listing-condition",
                formatCondition(listing.condition)
            );

            condition.dataset.condition =
                normalizeFilter(listing.condition);

            const seller = makeElement("div", "listing-seller");
            const sellerName = makeElement("span", "", listing.seller);

            seller.appendChild(sellerName);

            const posted = makeElement(
                "p",
                "listing-time",
                timeAgo(listing.createdAt)
            );

            info.appendChild(title);
            info.appendChild(price);
            info.appendChild(condition);
            info.appendChild(seller);
            info.appendChild(posted);

            card.appendChild(image);
            card.appendChild(info);

            card.addEventListener("click", function () {
                showListingDetails(listing);
            });

            listingsGrid.appendChild(card);
        });

        noListings.style.display =
            filteredListings.length === 0 ? "block" : "none";

        viewMoreButton.style.display =
            filteredListings.length > visibleCount ? "block" : "none";
    }

    // Creates a popup for listing details and forms
    function createPopup() {
        const overlay = document.createElement("div");

        overlay.style.position = "fixed";
        overlay.style.top = "0";
        overlay.style.left = "0";
        overlay.style.width = "100%";
        overlay.style.height = "100%";
        overlay.style.backgroundColor = "rgba(0, 0, 0, 0.6)";
        overlay.style.display = "flex";
        overlay.style.justifyContent = "center";
        overlay.style.alignItems = "center";
        overlay.style.zIndex = "1000";

        const popup = document.createElement("div");

        popup.style.backgroundColor = "white";
        popup.style.padding = "25px";
        popup.style.borderRadius = "12px";
        popup.style.width = "90%";
        popup.style.maxWidth = "450px";
        popup.style.maxHeight = "85vh";
        popup.style.overflowY = "auto";
        popup.style.boxSizing = "border-box";
        popup.style.color = "#111827";
        popup.style.boxShadow = "0 15px 40px rgba(0, 0, 0, 0.15)";

        overlay.appendChild(popup);
        document.body.appendChild(overlay);

        overlay.addEventListener("click", function (event) {
            if (event.target === overlay) {
                overlay.remove();
            }
        });

        return { overlay, popup };
    }

    // Shows the details of a marketplace listing
    function showListingDetails(listing) {
        const { overlay, popup } = createPopup();

        popup.style.maxWidth = "480px";
        popup.style.padding = "25px";

        const title = makeElement("h2", "", listing.title);

        title.style.fontSize = "24px";
        title.style.margin = "0 0 6px";
        title.style.overflowWrap = "anywhere";

        const price = makeElement(
            "p",
            "listing-price",
            formatPrice(listing.price)
        );

        price.style.fontSize = "23px";
        price.style.marginBottom = "15px";

        const category = makeElement(
            "p",
            "",
            "Category: " + formatCategory(listing.category)
        );

        const condition = makeElement(
            "p",
            "",
            "Condition: " + formatCondition(listing.condition)
        );

        const seller = makeElement(
            "p",
            "",
            "Seller: " + listing.seller
        );

        [category, condition, seller].forEach(function (detail) {
            detail.style.fontSize = "14px";
            detail.style.color = "#444";
            detail.style.marginBottom = "8px";
        });

        const divider = document.createElement("hr");

        divider.style.border = "none";
        divider.style.borderTop = "1px solid #e5e7eb";
        divider.style.margin = "16px 0";

        const descriptionHeading = makeElement(
            "h3",
            "",
            "Description"
        );

        descriptionHeading.style.fontSize = "16px";
        descriptionHeading.style.marginBottom = "8px";

        const description = makeElement(
            "p",
            "",
            listing.description || "No description provided."
        );

        description.style.fontSize = "14px";
        description.style.color = "#444";
        description.style.whiteSpace = "pre-wrap";
        description.style.overflowWrap = "anywhere";
        description.style.lineHeight = "1.6";
        description.style.marginBottom = "20px";

        const closeButton = document.createElement("button");

        closeButton.textContent = "Close";
        closeButton.type = "button";
        closeButton.style.backgroundColor = "#ba0c2f";
        closeButton.style.color = "white";
        closeButton.style.border = "none";
        closeButton.style.borderRadius = "6px";
        closeButton.style.padding = "10px 20px";
        closeButton.style.fontWeight = "600";
        closeButton.style.cursor = "pointer";
        closeButton.style.width = "100%";
        closeButton.style.marginTop = "10px";

        closeButton.addEventListener("click", function () {
            overlay.remove();
        });

        if (listing.image_path) {
            const { data } = supabase.storage
                .from("post_Images")
                .getPublicUrl(listing.image_path);

            const image = document.createElement("img");

            image.src = data.publicUrl;
            image.alt = listing.title;
            image.style.width = "100%";
            image.style.height = "260px";
            image.style.objectFit = "contain";
            image.style.backgroundColor = "#f7f7f7";
            image.style.borderRadius = "8px";
            image.style.marginBottom = "18px";

            popup.appendChild(image);
        }

        popup.appendChild(title);
        popup.appendChild(price);
        popup.appendChild(category);
        popup.appendChild(condition);
        popup.appendChild(seller);
        popup.appendChild(divider);
        popup.appendChild(descriptionHeading);
        popup.appendChild(description);

        // Only the listing owner can edit or delete
        if (currentUserId && listing.seller_id === currentUserId) {
            const editButton = document.createElement("button");

            editButton.textContent = "Edit Listing";
            editButton.type = "button";
            editButton.style.backgroundColor = "#f3f4f6";
            editButton.style.color = "#333";
            editButton.style.border = "1px solid #ddd";
            editButton.style.borderRadius = "6px";
            editButton.style.padding = "10px 16px";
            editButton.style.cursor = "pointer";
            editButton.style.marginRight = "10px";

            editButton.addEventListener("click", function () {
                overlay.remove();
                showEditForm(listing);
            });

            popup.appendChild(editButton);

            const deleteButton = document.createElement("button");

            deleteButton.textContent = "Delete Listing";
            deleteButton.type = "button";
            deleteButton.style.backgroundColor = "#fff1f3";
            deleteButton.style.color = "#ba0c2f";
            deleteButton.style.border = "1px solid #ba0c2f";
            deleteButton.style.borderRadius = "6px";
            deleteButton.style.padding = "10px 16px";
            deleteButton.style.cursor = "pointer";

            deleteButton.addEventListener("click", async function () {
                const confirmed = confirm(
                    "Are you sure you want to delete this listing?"
                );

                if (!confirmed) return;

                deleteButton.disabled = true;
                deleteButton.textContent = "Deleting...";

                const deleted = await deleteListing(listing);

                if (deleted) {
                    overlay.remove();
                } else {
                    deleteButton.disabled = false;
                    deleteButton.textContent = "Delete Listing";
                }
            });

            popup.appendChild(deleteButton);
        }

        popup.appendChild(closeButton);
    }

    function createFormInput(labelText, type, required = true) {
        const wrapper = document.createElement("div");
        wrapper.style.marginBottom = "12px";

        const label = document.createElement("label");

        label.textContent = labelText;
        label.style.display = "block";
        label.style.marginBottom = "5px";

        const input = document.createElement("input");

        input.type = type;
        input.required = required;
        input.style.width = "100%";
        input.style.padding = "10px";
        input.style.boxSizing = "border-box";
        input.style.borderRadius = "6px";
        input.style.border = "1px solid #d1d5db";

        wrapper.appendChild(label);
        wrapper.appendChild(input);

        return { wrapper, input };
    }

    // Make a dropdown for the selling form
    function createFormSelect(labelText, options) {
        const wrapper = document.createElement("div");
        wrapper.style.marginBottom = "12px";

        const label = document.createElement("label");

        label.textContent = labelText;
        label.style.display = "block";
        label.style.marginBottom = "5px";

        const select = document.createElement("select");

        select.required = true;
        select.style.width = "100%";
        select.style.padding = "10px";
        select.style.borderRadius = "6px";
        select.style.border = "1px solid #d1d5db";

        const placeholder = document.createElement("option");

        placeholder.value = "";
        placeholder.textContent = "Select an option";

        select.appendChild(placeholder);

        options.forEach(function (option) {
            const item = document.createElement("option");

            item.value = option.value;
            item.textContent = option.label;

            select.appendChild(item);
        });

        wrapper.appendChild(label);
        wrapper.appendChild(select);

        return { wrapper, select };
    }

    // Show the form to edit a listing
    function showEditForm(listing) {
        const { overlay, popup } = createPopup();
        const form = document.createElement("form");

        popup.appendChild(makeElement("h2", "", "Edit Listing"));

        const title = createFormInput("Item Name", "text");
        const price = createFormInput("Price ($)", "number");

        const category = createFormSelect("Category", [
            { value: "Textbooks", label: "Textbooks" },
            { value: "Electronics", label: "Electronics" },
            { value: "Dorm Essentials", label: "Dorm Essentials" },
            { value: "Clothing", label: "Clothing" },
            { value: "Tickets", label: "Tickets" },
            { value: "Other", label: "Other" }
        ]);

        const condition = createFormSelect("Condition", [
            { value: "New", label: "New" },
            { value: "Used Like New", label: "Used Like New" },
            { value: "Used", label: "Used" }
        ]);

        const description = document.createElement("textarea");

        title.input.value = listing.title;
        price.input.value = listing.price;
        price.input.min = "0";
        price.input.step = "0.01";

        category.select.value = formatCategory(listing.category);
        condition.select.value = formatCondition(listing.condition);

        description.value = listing.description || "";
        description.required = true;
        description.rows = 4;
        description.style.width = "100%";
        description.style.padding = "10px";
        description.style.boxSizing = "border-box";
        description.style.borderRadius = "6px";
        description.style.border = "1px solid #d1d5db";

        [
            title.wrapper,
            price.wrapper,
            category.wrapper,
            condition.wrapper,
            description
        ].forEach(field => {
            field.style.marginBottom = "12px";
            form.appendChild(field);
        });

        const save = makeElement("button", "", "Save Changes");
        save.type = "submit";

        const cancel = makeElement("button", "", "Cancel");
        cancel.type = "button";
        cancel.style.marginLeft = "10px";

        cancel.addEventListener("click", function () {
            overlay.remove();
        });

        form.appendChild(save);
        form.appendChild(cancel);
        popup.appendChild(form);

        // Save the edited listing
        form.addEventListener("submit", async function (event) {
            event.preventDefault();

            const amount = Number(price.input.value);

            if (
                !title.input.value.trim() ||
                !description.value.trim() ||
                price.input.value === "" ||
                !Number.isFinite(amount) ||
                amount < 0
            ) {
                alert("Please fill out all fields correctly.");
                return;
            }

            save.disabled = true;
            save.textContent = "Saving...";

            const updated = await updateListing(listing, {
                title: title.input.value.trim(),
                price: amount,
                category: category.select.value,
                condition: condition.select.value,
                description: description.value.trim()
            });

            if (updated) {
                overlay.remove();
            } else {
                save.disabled = false;
                save.textContent = "Save Changes";
            }
        });
    }

    // Shows the form for creating a listing
    function showSellForm() {
        const { overlay, popup } = createPopup();

        const heading = makeElement("h2", "", "Sell an Item");
        heading.style.marginBottom = "15px";

        const form = document.createElement("form");

        const titleField = createFormInput("Item Name", "text");
        const priceField = createFormInput("Price ($)", "number");
        const sellerField = createFormInput("Your Name", "text");
        const imageField = createFormInput("Item Image", "file", false);

        // Seller names come from the user's profile
        sellerField.input.readOnly = true;
        sellerField.input.required = false;
        sellerField.input.placeholder = "Loading your name...";
        sellerField.input.style.backgroundColor = "#f3f4f6";

        supabase.auth.getUser().then(async function ({ data }) {
            if (data.user) {
                sellerField.input.value = await sellerName(data.user.id);
            }
        });

        imageField.input.accept = "image/*";

        const imagePreview = document.createElement("img");

        imagePreview.style.display = "none";
        imagePreview.style.width = "100%";
        imagePreview.style.maxHeight = "200px";
        imagePreview.style.objectFit = "contain";
        imagePreview.style.marginTop = "10px";
        imagePreview.style.borderRadius = "8px";

        imageField.input.addEventListener("change", function () {
            const file = imageField.input.files[0];

            if (!file) {
                imagePreview.style.display = "none";
                imagePreview.removeAttribute("src");
                return;
            }

            if (
                !file.type.startsWith("image/") ||
                file.size > 5 * 1024 * 1024
            ) {
                alert("Please choose an image smaller than 5 MB.");

                imageField.input.value = "";
                imagePreview.style.display = "none";

                return;
            }

            const previewUrl = URL.createObjectURL(file);

            imagePreview.onload = function () {
                URL.revokeObjectURL(previewUrl);
            };

            imagePreview.src = previewUrl;
            imagePreview.style.display = "block";
        });

        imageField.wrapper.appendChild(imagePreview);

        priceField.input.min = "0";
        priceField.input.step = "0.01";

        const categoryField = createFormSelect("Category", [
            { value: "Textbooks", label: "Textbooks" },
            { value: "Electronics", label: "Electronics" },
            { value: "Dorm Essentials", label: "Dorm Essentials" },
            { value: "Clothing", label: "Clothing" },
            { value: "Tickets", label: "Tickets" },
            { value: "Other", label: "Other" }
        ]);

        const conditionField = createFormSelect("Condition", [
            { value: "New", label: "New" },
            { value: "Used Like New", label: "Used Like New" },
            { value: "Used", label: "Used" }
        ]);

        const descriptionWrapper = document.createElement("div");

        descriptionWrapper.style.marginBottom = "12px";

        const descriptionLabel = makeElement(
            "label",
            "",
            "Description"
        );

        descriptionLabel.style.display = "block";
        descriptionLabel.style.marginBottom = "5px";

        const descriptionInput = document.createElement("textarea");

        descriptionInput.required = true;
        descriptionInput.rows = 4;
        descriptionInput.style.width = "100%";
        descriptionInput.style.padding = "10px";
        descriptionInput.style.boxSizing = "border-box";
        descriptionInput.style.borderRadius = "6px";
        descriptionInput.style.border = "1px solid #d1d5db";

        descriptionWrapper.appendChild(descriptionLabel);
        descriptionWrapper.appendChild(descriptionInput);

        const submitButton = document.createElement("button");

        submitButton.type = "submit";
        submitButton.textContent = "Post Listing";

        const cancelButton = document.createElement("button");

        cancelButton.type = "button";
        cancelButton.textContent = "Cancel";
        cancelButton.style.marginLeft = "10px";

        cancelButton.addEventListener("click", function () {
            overlay.remove();
        });

        form.appendChild(titleField.wrapper);
        form.appendChild(priceField.wrapper);
        form.appendChild(categoryField.wrapper);
        form.appendChild(conditionField.wrapper);
        form.appendChild(sellerField.wrapper);
        form.appendChild(imageField.wrapper);
        form.appendChild(descriptionWrapper);
        form.appendChild(submitButton);
        form.appendChild(cancelButton);

        popup.appendChild(heading);
        popup.appendChild(form);

        form.addEventListener("submit", async function (event) {
            event.preventDefault();

            if (submitButton.disabled) return;

            const title = titleField.input.value.trim();
            const price = Number(priceField.input.value);
            const category = categoryField.select.value;
            const condition = conditionField.select.value;
            const description = descriptionInput.value.trim();

            if (
                !title ||
                !description ||
                !category ||
                !condition ||
                priceField.input.value === "" ||
                !Number.isFinite(price) ||
                price < 0
            ) {
                alert("Please fill out all fields correctly.");
                return;
            }

            submitButton.disabled = true;
            submitButton.textContent = "Posting Listing...";

            const newListing = {
                title: title,
                price: price,
                category: category,
                condition: condition,
                description: description
            };

            const { data: { user }, error: authError } =
                await supabase.auth.getUser();

            if (authError || !user) {
                alert("Please sign in to sell an item.");

                submitButton.disabled = false;
                submitButton.textContent = "Post Listing";

                return;
            }

            newListing.seller_id = user.id;

            const selectedImage = imageField.input.files[0];

            if (selectedImage) {
                submitButton.textContent = "Uploading image...";

                try {
                    newListing.image_path = await uploadMarketplaceImage(
                        selectedImage,
                        user.id
                    );
                } catch (error) {
                    alert("Image upload failed. Please try again.");

                    submitButton.disabled = false;
                    submitButton.textContent = "Post Listing";

                    return;
                }
            }

            const savedListing = await saveListings(newListing);

            if (!savedListing) {
                if (newListing.image_path) {
                    const { error: cleanupError } = await supabase.storage
                        .from("post_Images")
                        .remove([newListing.image_path]);

                    if (cleanupError) {
                        console.error(
                            "Could not clean up uploaded image:",
                            cleanupError
                        );
                    }
                }

                submitButton.disabled = false;
                submitButton.textContent = "Post Listing";

                alert("Your listing could not be saved.");

                return;
            }

            listings.unshift({
                ...savedListing,
                createdAt: new Date(savedListing.created_at).getTime(),
                seller: await sellerName(savedListing.seller_id)
            });

            visibleCount = PAGE_SIZE;

            searchInput.value = "";
            categoryFilter.selectedIndex = 0;
            conditionFilter.selectedIndex = 0;
            minPriceInput.value = "";
            maxPriceInput.value = "";

            overlay.remove();
            displayListings();
        });
    }

    function refreshListings() {
        visibleCount = PAGE_SIZE;
        displayListings();
    }

    // Search and filter events
    searchInput.addEventListener("input", refreshListings);
    categoryFilter.addEventListener("change", refreshListings);
    conditionFilter.addEventListener("change", refreshListings);
    minPriceInput.addEventListener("input", refreshListings);
    maxPriceInput.addEventListener("input", refreshListings);

    // Show or hide the price inputs
    priceButton.addEventListener("click", function () {
        const isVisible = priceDropdown.style.display === "flex";

        priceDropdown.style.display = isVisible ? "none" : "flex";
    });

    // Clear all filters
    clearButton.addEventListener("click", function () {
        searchInput.value = "";
        categoryFilter.selectedIndex = 0;
        conditionFilter.selectedIndex = 0;
        minPriceInput.value = "";
        maxPriceInput.value = "";

        priceDropdown.style.display = "none";

        refreshListings();
    });

    sellButton.addEventListener("click", function () {
        showSellForm();
    });

    viewMoreButton.addEventListener("click", function () {
        visibleCount += PAGE_SIZE;
        displayListings();
    });

    priceDropdown.style.display = "none";

    loadListings().then(function (data) {
        listings = data;
        displayListings();
    });
}
