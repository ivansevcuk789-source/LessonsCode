
(function () {
    "use strict";

    const STORAGE_KEY = "lessonsCodeLanguage";

    const LANGUAGES = {
        uk: "Українська",
        ru: "Русский",
        en: "English",
        pl: "Polski",
        de: "Deutsch",
        fr: "Français",
        es: "Español",
        ar: "العربية"
    };

    let currentLanguage = localStorage.getItem(STORAGE_KEY) || "uk";
    let translationVersion = 0;

    const originalTexts = new WeakMap();
    const originalAttributes = new WeakMap();
    const cache = new Map();

    function getOriginal(node) {
        if (!originalTexts.has(node)) {
            originalTexts.set(node, node.textContent);
        }
        return originalTexts.get(node);
    }

    function translate(text, language) {
        if (!text.trim() || language === "uk") {
            return Promise.resolve(text);
        }

        const key = language + "|" + text;

        if (cache.has(key)) {
            return Promise.resolve(cache.get(key));
        }

        const url = new URL(
            "https://translate.googleapis.com/translate_a/single"
        );

        url.searchParams.set("client", "gtx");
        url.searchParams.set("sl", "uk");
        url.searchParams.set("tl", language);
        url.searchParams.set("dt", "t");
        url.searchParams.set("q", text);

        return fetch(url)
            .then(response => {
                if (!response.ok) {
                    throw new Error("Translation error");
                }
                return response.json();
            })
            .then(data => {
                const result = data[0]
                    .map(part => part[0] || "")
                    .join("");

                if (result) cache.set(key, result);
                return result || text;
            })
            .catch(() => text);
    }

    function ignored(node) {
        const parent = node.parentElement;

        if (!parent) return true;

        return !!parent.closest(
            "script,style,noscript,code,pre,textarea,input," +
            "select,option,svg,[translate='no'],#lc-language-box"
        );
    }

    function getTextNodes(root) {
        const result = [];
        const walker = document.createTreeWalker(
            root,
            NodeFilter.SHOW_TEXT
        );

        while (walker.nextNode()) {
            const node = walker.currentNode;

            if (node.textContent.trim() && !ignored(node)) {
                result.push(node);
            }
        }

        return result;
    }

    async function translateNode(node, language, version) {
        const original = getOriginal(node);

        if (language === "uk") {
            node.textContent = original;
            return;
        }

        const result = await translate(original, language);

        if (version === translationVersion) {
            node.textContent = result;
        }
    }

    async function translateAttributes(language, version) {
        const elements = document.querySelectorAll(
            "[placeholder],[title],[aria-label]"
        );

        for (const element of elements) {
            for (const attribute of [
                "placeholder",
                "title",
                "aria-label"
            ]) {
                const value = element.getAttribute(attribute);
                if (!value) continue;

                let states = originalAttributes.get(element);

                if (!states) {
                    states = {};
                    originalAttributes.set(element, states);
                }

                if (!(attribute in states)) {
                    states[attribute] = value;
                }

                const original = states[attribute];

                const result = await translate(original, language);

                if (version !== translationVersion) return;

                element.setAttribute(
                    attribute,
                    language === "uk" ? original : result
                );
            }
        }
    }

    async function translatePage(language) {
        if (!LANGUAGES[language]) language = "uk";

        currentLanguage = language;
        localStorage.setItem(STORAGE_KEY, language);

        const version = ++translationVersion;

        document.documentElement.lang = language;
        document.documentElement.dir =
            language === "ar" ? "rtl" : "ltr";

        const nodes = getTextNodes(document.body);
        const batchSize = 5;

        for (let i = 0; i < nodes.length; i += batchSize) {
            if (version !== translationVersion) return;

            const batch = nodes.slice(i, i + batchSize);

            await Promise.all(
                batch.map(node =>
                    translateNode(node, language, version)
                )
            );
        }

        await translateAttributes(language, version);
    }

    function createSelector() {
        if (document.getElementById("lc-language-box")) return;

        const style = document.createElement("style");

        style.textContent = `
            #lc-language-box {
                position: fixed;
                top: 14px;
                right: 16px;
                z-index: 999999;
                font-family: Arial, sans-serif;
                direction: ltr;
            }

            #lc-language-toggle {
                padding: 10px 14px;
                background: #5865df;
                color: white;
                border: none;
                border-radius: 10px;
                cursor: pointer;
                font-size: 14px;
                font-weight: bold;
                box-shadow: 0 4px 15px #0002;
            }

            #lc-language-menu {
                display: none;
                position: absolute;
                right: 0;
                top: 45px;
                width: 180px;
                max-height: 300px;
                overflow-y: auto;
                padding: 6px;
                background: white;
                border-radius: 10px;
                box-shadow: 0 5px 20px #0003;
            }

            #lc-language-menu.open {
                display: block;
            }

            #lc-language-menu button {
                display: block;
                width: 100%;
                padding: 10px;
                border: none;
                background: white;
                color: #26334d;
                text-align: left;
                cursor: pointer;
                border-radius: 6px;
            }

            #lc-language-menu button:hover,
            #lc-language-menu button.selected {
                background: #e7ecff;
                color: #4055d6;
            }

            @media(max-width:600px) {
                #lc-language-box {
                    top: 8px;
                    right: 8px;
                }
            }
        `;

        document.head.appendChild(style);

        const box = document.createElement("div");
        box.id = "lc-language-box";

        const toggle = document.createElement("button");
        toggle.id = "lc-language-toggle";
        toggle.type = "button";

        const menu = document.createElement("div");
        menu.id = "lc-language-menu";

        function updateToggle() {
            toggle.textContent =
                "🌐 " + LANGUAGES[currentLanguage] + " ▼";
        }

        Object.entries(LANGUAGES).forEach(([code, name]) => {
            const button = document.createElement("button");

            button.type = "button";
            button.textContent = name;

            if (code === currentLanguage) {
                button.classList.add("selected");
            }

            button.addEventListener("click", async () => {
                menu.classList.remove("open");

                await translatePage(code);

                menu.querySelectorAll("button").forEach(item => {
                    item.classList.remove("selected");
                });

                button.classList.add("selected");
                updateToggle();
            });

            menu.appendChild(button);
        });

        toggle.addEventListener("click", () => {
            menu.classList.toggle("open");
        });

        document.addEventListener("click", event => {
            if (!box.contains(event.target)) {
                menu.classList.remove("open");
            }
        });

        box.appendChild(toggle);
        box.appendChild(menu);
        document.body.appendChild(box);

        updateToggle();
    }

    function watchNewContent() {
        const observer = new MutationObserver(records => {
            if (currentLanguage === "uk") return;

            const version = translationVersion;

            records.forEach(record => {
                record.addedNodes.forEach(node => {
                    if (node.nodeType === Node.TEXT_NODE) {
                        if (!ignored(node)) {
                            translateNode(
                                node,
                                currentLanguage,
                                version
                            );
                        }
                    } else if (node.nodeType === Node.ELEMENT_NODE) {
                        if (
                            node.id === "lc-language-box" ||
                            node.closest("#lc-language-box")
                        ) return;

                        getTextNodes(node).forEach(textNode => {
                            translateNode(
                                textNode,
                                currentLanguage,
                                version
                            );
                        });
                    }
                });
            });
        });

        observer.observe(document.body, {
            childList: true,
            subtree: true
        });
    }

    function start() {
        createSelector();
        watchNewContent();
        translatePage(currentLanguage);
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", start);
    } else {
        start();
    }
})();
