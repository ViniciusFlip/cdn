
/*
 * OMDA — Permissions Service
 * Responsabilidade:
 * - Listar usuários do Firestore
 * - Consultar e editar role
 * - Gerenciar permissions.pages
 * - Gerenciar permissions.actions
 *
 * Não altera app.js ou sessionService.js.
 */

import {
    collection,
    getDocs,
    doc,
    updateDoc,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

import { db } from "../../firebase/config.js";

/* =========================================
   CONFIGURAÇÃO
========================================= */

const COLLECTION = "users";

const ROLES = {
    user: "Usuário",
    tester: "Tester",
    ops: "Operações",
    admin: "Administrador",
    adm: "Administrador"
};

const PAGES = {
    home: "Início",
    fansubs: "Fansubs",
    torrents: "Torrents",
    recentes: "Recentes",
    mangas: "Mangás",
    conquistas: "Conquistas",
    crc: "CRC",
    forum: "Fórum",
    faq: "FAQ",
    top10: "Top 10",
    trackerStats: "Estatísticas",
    bank: "Banco",
    invite: "Convites",
    teamsView: "Equipes",
    forums: "Fóruns",
    memberlist: "Membros",
    staff: "Equipe",
    propagandas: "Propagandas",
    wiki: "Wiki",
    uploads: "Uploads",
    usuarios: "Usuários",
    superchat: "Superchat",
    perfil: "Perfil",
    detalhe: "Detalhes"
};

const ACTIONS = {
    upload: "Enviar torrents",
    editTorrent: "Editar torrents",
    deleteTorrent: "Excluir torrents",
    moderate: "Moderar conteúdo",
    manageUsers: "Gerenciar usuários",
    managePermissions: "Gerenciar permissões"
};

/*
 * Opcional: informe aqui os UIDs autorizados
 * a utilizar o painel, como camada adicional.
 *
 * Se vazio, exige role admin ou adm.
 */
const DEVELOPER_UIDS = [];

/* =========================================
   ESTADO
========================================= */

const initialized = new WeakSet();

let users = [];
let selectedUser = null;

/* =========================================
   INICIALIZAÇÃO
========================================= */

function initPermissionsPanel(root) {
    if (!root || initialized.has(root)) return;

    initialized.add(root);

    const elements = {
        status: root.querySelector("[data-permissions-status]"),
        search: root.querySelector("[data-permissions-search]"),
        users: root.querySelector("[data-permissions-users]"),
        count: root.querySelector("[data-permissions-count]"),
        empty: root.querySelector("[data-permissions-empty]"),
        editor: root.querySelector("[data-permissions-editor]"),
        name: root.querySelector("[data-permissions-user-name]"),
        email: root.querySelector("[data-permissions-user-email]"),
        uid: root.querySelector("[data-permissions-user-uid]"),
        userStatus: root.querySelector("[data-permissions-user-status]"),
        role: root.querySelector("[data-permissions-role]"),
        pages: root.querySelector("[data-permissions-pages]"),
        actions: root.querySelector("[data-permissions-actions]"),
        save: root.querySelector("[data-permissions-save]"),
        reset: root.querySelector("[data-permissions-reset]"),
        refresh: root.querySelector("[data-permissions-refresh]")
    };

    if (Object.values(elements).some(element => !element)) {
        console.warn("[Permissions] Estrutura HTML incompleta.");
        initialized.delete(root);
        return;
    }

    function notify(message, type = "info") {
        elements.status.textContent = message;
        elements.status.classList.remove("hidden");

        elements.status.className =
            "rounded-lg border px-4 py-3 text-sm " +
            (type === "error"
                ? "border-red-500/30 bg-red-500/10 text-red-300"
                : type === "success"
                    ? "border-green-500/30 bg-green-500/10 text-green-300"
                    : "border-white/10 bg-white/5 text-gray-300");
    }

    function clearNotify() {
        elements.status.classList.add("hidden");
        elements.status.textContent = "";
    }

    /* =====================================
       AUTORIZAÇÃO DO PAINEL
    ===================================== */

    async function authorize() {
        const currentUser = window.currentUser;

        if (!currentUser) {
            notify("É necessário estar autenticado.", "error");
            return false;
        }

        if (DEVELOPER_UIDS.length > 0) {
            if (!DEVELOPER_UIDS.includes(currentUser.uid)) {
                notify("Acesso não autorizado.", "error");
                return false;
            }

            return true;
        }

        const role = String(currentUser.role || "").toLowerCase();

        if (!["admin", "adm"].includes(role)) {
            notify("Acesso não autorizado.", "error");
            return false;
        }

        return true;
    }

    /* =====================================
       LISTAGEM
    ===================================== */

    async function loadUsers() {
        clearNotify();

        elements.users.innerHTML = `
            <div class="p-5 text-sm text-gray-500">
                Carregando usuários...
            </div>
        `;

        try {
            const snapshot = await getDocs(collection(db, COLLECTION));

            users = snapshot.docs.map(item => ({
                uid: item.id,
                ...item.data()
            }));

            users.sort((a, b) =>
                String(a.name || a.email || "")
                    .localeCompare(String(b.name || b.email || ""))
            );

            renderUsers();

        } catch (error) {
            console.error("[Permissions] Erro ao carregar:", error);

            elements.users.innerHTML = `
                <div class="p-5 text-sm text-red-400">
                    Não foi possível carregar os usuários.
                </div>
            `;

            notify("Erro ao consultar usuários no Firestore.", "error");
        }
    }

    function renderUsers() {
        const term = elements.search.value.trim().toLowerCase();

        const filtered = users.filter(user => {
            const content = [
                user.name,
                user.email,
                user.uid
            ].join(" ").toLowerCase();

            return content.includes(term);
        });

        elements.count.textContent =
            `${filtered.length} usuário(s) encontrado(s)`;

        if (!filtered.length) {
            elements.users.innerHTML = `
                <div class="p-5 text-sm text-gray-500">
                    Nenhum usuário encontrado.
                </div>
            `;
            return;
        }

        elements.users.innerHTML = filtered.map(user => {
            const name = escapeHTML(user.name || "Sem nome");
            const email = escapeHTML(user.email || user.uid);
            const active = user.active !== false;
            const selected = selectedUser?.uid === user.uid;

            return `
                <button
                    type="button"
                    data-select-user="${escapeHTML(user.uid)}"
                    class="block w-full border-b border-white/5 px-4 py-3 text-left transition hover:bg-white/5
                    ${selected ? "bg-indigo-500/10 border-l-2 border-l-indigo-500" : ""}"
                >
                    <div class="flex items-center justify-between gap-2">
                        <span class="truncate text-sm font-medium text-white">
                            ${name}
                        </span>

                        <span class="h-2 w-2 shrink-0 rounded-full
                            ${active ? "bg-green-500" : "bg-red-500"}">
                        </span>
                    </div>

                    <span class="mt-1 block truncate text-xs text-gray-500">
                        ${email}
                    </span>

                    <span class="mt-1 block text-xs text-gray-600">
                        ${escapeHTML(ROLES[user.role] || user.role || "Sem nível")}
                    </span>
                </button>
            `;
        }).join("");
    }

    /* =====================================
       EDITOR
    ===================================== */

    function renderEditor(user) {
        selectedUser = user;

        elements.empty.classList.add("hidden");
        elements.editor.classList.remove("hidden");

        elements.name.textContent = user.name || "Sem nome";
        elements.email.textContent = user.email || "Sem e-mail";
        elements.uid.textContent = `UID: ${user.uid}`;

        elements.userStatus.textContent =
            user.active === false ? "Inativo" : "Ativo";

        elements.userStatus.className =
            "w-fit rounded-full px-3 py-1 text-xs " +
            (user.active === false
                ? "bg-red-500/10 text-red-400"
                : "bg-green-500/10 text-green-400");

        elements.role.value = ROLES[user.role]
            ? user.role
            : "user";

        renderPermissionGroup(
            elements.pages,
            PAGES,
            user.permissions?.pages || {},
            "page"
        );

        renderPermissionGroup(
            elements.actions,
            ACTIONS,
            user.permissions?.actions || {},
            "action"
        );

        renderUsers();
    }

    function renderPermissionGroup(container, schema, current, type) {
        container.innerHTML = Object.entries(schema).map(([key, label]) => {
            const checked = current[key] === true;

            return `
                <label class="flex cursor-pointer items-center gap-3 rounded-lg border border-white/5 bg-white/[0.02] p-3 hover:bg-white/5">
                    <input
                        type="checkbox"
                        data-permission-type="${type}"
                        data-permission-key="${key}"
                        ${checked ? "checked" : ""}
                        class="h-4 w-4 accent-indigo-500"
                    >

                    <span class="text-sm text-gray-300">
                        ${escapeHTML(label)}
                    </span>
                </label>
            `;
        }).join("");
    }

    /* =====================================
       SALVAR
    ===================================== */

    async function savePermissions() {
        if (!selectedUser) return;

        const confirmed = await authorize();
        if (!confirmed) return;

        elements.save.disabled = true;
        elements.save.textContent = "Salvando...";

        try {
            const pages = {
                ...(selectedUser.permissions?.pages || {})
            };

            const actions = {
                ...(selectedUser.permissions?.actions || {})
            };

            root.querySelectorAll('[data-permission-type="page"]').forEach(input => {
                pages[input.dataset.permissionKey] = input.checked;
            });

            root.querySelectorAll('[data-permission-type="action"]').forEach(input => {
                actions[input.dataset.permissionKey] = input.checked;
            });

            const role = elements.role.value;

            await updateDoc(doc(db, COLLECTION, selectedUser.uid), {
                role,
                permissions: {
                    ...(selectedUser.permissions || {}),
                    pages,
                    actions
                },
                permissionsUpdatedAt: serverTimestamp(),
                permissionsUpdatedBy: window.currentUser.uid
            });

            selectedUser = {
                ...selectedUser,
                role,
                permissions: {
                    ...(selectedUser.permissions || {}),
                    pages,
                    actions
                }
            };

            const index = users.findIndex(user => user.uid === selectedUser.uid);

            if (index !== -1) {
                users[index] = selectedUser;
            }

            renderEditor(selectedUser);
            notify("Permissões salvas com sucesso.", "success");

        } catch (error) {
            console.error("[Permissions] Erro ao salvar:", error);
            notify("Não foi possível salvar as permissões.", "error");

        } finally {
            elements.save.disabled = false;
            elements.save.textContent = "Salvar alterações";
        }
    }

    /* =====================================
       LIMPAR PERMISSÕES PERSONALIZADAS
    ===================================== */

    async function resetPermissions() {
        if (!selectedUser) return;

        const confirmed = await authorize();
        if (!confirmed) return;

        const proceed = window.confirm(
            "Limpar as permissões personalizadas deste usuário?"
        );

        if (!proceed) return;

        elements.reset.disabled = true;

        try {
            await updateDoc(doc(db, COLLECTION, selectedUser.uid), {
                permissions: {},
                permissionsUpdatedAt: serverTimestamp(),
                permissionsUpdatedBy: window.currentUser.uid
            });

            selectedUser = {
                ...selectedUser,
                permissions: {}
            };

            const index = users.findIndex(user => user.uid === selectedUser.uid);

            if (index !== -1) {
                users[index] = selectedUser;
            }

            renderEditor(selectedUser);
            notify("Permissões personalizadas removidas.", "success");

        } catch (error) {
            console.error("[Permissions] Erro ao limpar:", error);
            notify("Não foi possível limpar as permissões.", "error");

        } finally {
            elements.reset.disabled = false;
        }
    }

    /* =====================================
       EVENTOS
    ===================================== */

    elements.search.addEventListener("input", renderUsers);

    elements.users.addEventListener("click", event => {
        const button = event.target.closest("[data-select-user]");
        if (!button) return;

        const user = users.find(item =>
            item.uid === button.dataset.selectUser
        );

        if (user) {
            clearNotify();
            renderEditor(user);
        }
    });

    elements.save.addEventListener("click", savePermissions);
    elements.reset.addEventListener("click", resetPermissions);
    elements.refresh.addEventListener("click", loadUsers);

    /* =====================================
       SEGURANÇA BÁSICA DE HTML
    ===================================== */

    function escapeHTML(value) {
        return String(value).replace(/[&<>"']/g, char => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#039;"
        })[char]);
    }

    /* =====================================
       START
    ===================================== */

    authorize().then(allowed => {
        if (allowed) loadUsers();
    });
}

/* =========================================
   DETECTOR DO COMPONENTE
========================================= */

function scanPermissionsComponents() {
    document.querySelectorAll("[data-permissions-panel]").forEach(root => {
        initPermissionsPanel(root);
    });
}

function startPermissionsService() {
    scanPermissionsComponents();

    const observer = new MutationObserver(() => {
        scanPermissionsComponents();
    });

    observer.observe(document.documentElement, {
        childList: true,
        subtree: true
    });
}

startPermissionsService();
