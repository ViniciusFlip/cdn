
/* =========================================================
   OMDA - USER SERVICE
   CRUD + PERMISSÕES POR ROLE
   Firebase independente
========================================================= */

import { initializeApp, getApps } from
    "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";

import {
    getAuth,
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

import {
    getFirestore,
    collection,
    doc,
    getDoc,
    getDocs,
    updateDoc,
    setDoc,
    onSnapshot,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

/* =========================================================
   FIREBASE CONFIG
========================================================= */

const firebaseConfig = {
    apiKey: "AIzaSyCUdvLKNzNyqhRuPGl3OW16QDK4G8j2-A",
    authDomain: "engineomda.firebaseapp.com",
    projectId: "engineomda",
    storageBucket: "engineomda.firebasestorage.app",
    messagingSenderId: "151196305319",
    appId: "1:151196305319:web:f146670c5edc4cd0339882"
};

const firebaseApp =
    getApps().find(app => app.options.projectId === firebaseConfig.projectId)
    || initializeApp(firebaseConfig);

const auth = getAuth(firebaseApp);
const db = getFirestore(firebaseApp);

/* =========================================================
   CONFIGURAÇÕES
========================================================= */

const COLLECTION_USERS = "users";
const PERMISSION_DOC = "__role_permissions__";

const ROLES = [
    "user",
    "uploader",
    "tester",
    "admin",
    "sysops"
];

const DEFAULT_PERMISSIONS = {
    developer: ["tester"]
};

let currentUser = null;
let currentUserData = null;
let rolePermissions = DEFAULT_PERMISSIONS;

let unsubscribeUsers = null;
let unsubscribePermissions = null;
let unsubscribeCurrentUser = null;

let editingUser = null;

/* =========================================================
   UTILITÁRIOS
========================================================= */

const $ = selector => document.querySelector(selector);

function escapeHTML(value = "") {
    return String(value).replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);
}

function isAdmin() {
    return ["admin", "sysops"].includes(currentUserData?.role);
}

function setMessage(message, type = "info") {
    const element = $("[data-user-message]");

    if (!element) {
        console.log("[OMDA USER]", message);
        return;
    }

    element.textContent = message;
    element.dataset.type = type;
}

/* =========================================================
   PERMISSÕES GLOBAIS
========================================================= */

function applyPermissions() {
    const role = currentUserData?.role || null;

    document.querySelectorAll("[data-permission]").forEach(element => {
        const permission = element.dataset.permission;

        const allowedRoles = rolePermissions[permission] || [];

        const allowed = Boolean(
            role && allowedRoles.includes(role)
        );

        element.hidden = !allowed;
    });

    document.querySelectorAll("[data-admin-only]").forEach(element => {
        element.hidden = !isAdmin();
    });

    document.querySelectorAll("[data-role]").forEach(element => {
        const allowedRoles = element.dataset.role
            .split(",")
            .map(value => value.trim());

        element.hidden = !allowedRoles.includes(role);
    });
}

/* =========================================================
   OBSERVAR COMPONENTES DINÂMICOS
========================================================= */

const observer = new MutationObserver(() => {
    applyPermissions();
});

observer.observe(document.documentElement, {
    childList: true,
    subtree: true
});

/* =========================================================
   CARREGAR PERMISSÕES DO FIRESTORE
========================================================= */

function iniciarPermissoes() {
    if (unsubscribePermissions) {
        unsubscribePermissions();
    }

    const permissionRef = doc(
        db,
        COLLECTION_USERS,
        PERMISSION_DOC
    );

    unsubscribePermissions = onSnapshot(permissionRef, snapshot => {
        if (snapshot.exists()) {
            const data = snapshot.data();

            rolePermissions = {
                ...DEFAULT_PERMISSIONS,
                ...(data.permissions || {})
            };
        } else {
            rolePermissions = DEFAULT_PERMISSIONS;
        }

        applyPermissions();
        renderPermissionRoles();

    }, error => {
        console.error("Erro ao carregar permissões:", error);
    });
}

/* =========================================================
   SALVAR PERMISSÕES
========================================================= */

async function salvarPermissoes() {
    if (!isAdmin()) {
        setMessage("Sem autorização.", "error");
        return;
    }

    const developerRoles = [
        ...document.querySelectorAll(
            '[data-role-permission="developer"]:checked'
        )
    ].map(input => input.value);

    try {
        await setDoc(
            doc(db, COLLECTION_USERS, PERMISSION_DOC),
            {
                permissions: {
                    ...rolePermissions,
                    developer: developerRoles
                },
                updatedAt: serverTimestamp(),
                updatedBy: currentUser.uid
            },
            { merge: true }
        );

        setMessage("Permissões atualizadas.", "success");

    } catch (error) {
        console.error(error);
        setMessage("Erro ao salvar permissões.", "error");
    }
}

/* =========================================================
   RENDERIZAR CONFIGURAÇÃO DE ROLES
========================================================= */

function renderPermissionRoles() {
    const container = $("[data-permission-roles]");

    if (!container) return;

    container.innerHTML = ROLES.map(role => `
        <label class="flex items-center gap-2">
            <input
                type="checkbox"
                value="${role}"
                data-role-permission="developer"
                ${rolePermissions.developer?.includes(role) ? "checked" : ""}
            >
            <span>${role}</span>
        </label>
    `).join("");
}

/* =========================================================
   LISTAR USUÁRIOS
========================================================= */

async function carregarUsuarios() {
    const list = $("#usersList");

    if (!list || !isAdmin()) return;

    try {
        const snapshot = await getDocs(
            collection(db, COLLECTION_USERS)
        );

        list.innerHTML = "";

        snapshot.forEach(userDoc => {
            if (userDoc.id === PERMISSION_DOC) return;

            const user = userDoc.data();
            const uid = userDoc.id;

            const active = user.active === true;

            list.insertAdjacentHTML("beforeend", `
                <tr data-user-uid="${escapeHTML(uid)}">
                    <td>${escapeHTML(user.name || "Sem nome")}</td>

                    <td>${escapeHTML(user.email || "-")}</td>

                    <td>${escapeHTML(user.role || "user")}</td>

                    <td>${Number(user.downloads || 0)}</td>

                    <td>
                        <span class="${active ? "text-green-500" : "text-red-500"}">
                            ${active ? "Ativo" : "Inativo"}
                        </span>
                    </td>

                    <td>
                        <button
                            type="button"
                            data-edit-user="${escapeHTML(uid)}"
                        >
                            Editar
                        </button>

                        <button
                            type="button"
                            data-toggle-user="${escapeHTML(uid)}"
                            data-active="${active}"
                        >
                            ${active ? "Desativar" : "Ativar"}
                        </button>
                    </td>
                </tr>
            `);
        });

    } catch (error) {
        console.error("Erro ao listar usuários:", error);
        setMessage("Não foi possível carregar os usuários.", "error");
    }
}

/* =========================================================
   ABRIR EDIÇÃO
========================================================= */

async function editarUsuario(uid) {
    try {
        const snapshot = await getDoc(
            doc(db, COLLECTION_USERS, uid)
        );

        if (!snapshot.exists()) return;

        const user = snapshot.data();

        editingUser = uid;

        $("#editUserUid").value = uid;
        $("#editUserName").value = user.name || "";
        $("#editUserEmail").value = user.email || "";
        $("#editUserRole").value = user.role || "user";
        $("#editUserActive").checked = user.active === true;

        const modal = $("#userEditModal");

        if (modal) {
            modal.hidden = false;
            modal.classList.remove("hidden");
        }

    } catch (error) {
        console.error("Erro ao abrir usuário:", error);
    }
}

/* =========================================================
   SALVAR EDIÇÃO
========================================================= */

async function salvarUsuario() {
    if (!isAdmin() || !editingUser) return;

    const uid = editingUser;

    const name = $("#editUserName")?.value.trim();
    const email = $("#editUserEmail")?.value.trim();
    const role = $("#editUserRole")?.value;
    const active = $("#editUserActive")?.checked;

    if (!name || !email || !ROLES.includes(role)) {
        setMessage("Verifique os dados do usuário.", "error");
        return;
    }

    try {
        await updateDoc(
            doc(db, COLLECTION_USERS, uid),
            {
                name,
                email,
                role,
                active
            }
        );

        fecharModal();
        await carregarUsuarios();

        setMessage("Usuário atualizado.", "success");

    } catch (error) {
        console.error("Erro ao salvar usuário:", error);
        setMessage("Erro ao atualizar usuário.", "error");
    }
}

/* =========================================================
   ATIVAR / DESATIVAR
========================================================= */

async function alternarUsuario(uid, active) {
    if (!isAdmin()) return;

    try {
        await updateDoc(
            doc(db, COLLECTION_USERS, uid),
            {
                active: !active
            }
        );

        await carregarUsuarios();

    } catch (error) {
        console.error("Erro ao alterar usuário:", error);
        setMessage("Erro ao alterar status.", "error");
    }
}

/* =========================================================
   FECHAR MODAL
========================================================= */

function fecharModal() {
    const modal = $("#userEditModal");

    if (modal) {
        modal.hidden = true;
        modal.classList.add("hidden");
    }

    editingUser = null;
}

/* =========================================================
   EVENTOS
========================================================= */

document.addEventListener("click", event => {
    const editButton = event.target.closest("[data-edit-user]");

    if (editButton) {
        editarUsuario(editButton.dataset.editUser);
        return;
    }

    const toggleButton = event.target.closest("[data-toggle-user]");

    if (toggleButton) {
        alternarUsuario(
            toggleButton.dataset.toggleUser,
            toggleButton.dataset.active === "true"
        );
        return;
    }

    if (
        event.target.closest("#closeUserModal") ||
        event.target.closest("#cancelUserEdit")
    ) {
        fecharModal();
    }

    if (event.target.closest("#saveUserEdit")) {
        salvarUsuario();
    }

    if (event.target.closest("[data-save-permissions]")) {
        salvarPermissoes();
    }

    if (event.target.closest("[data-reload-users]")) {
        carregarUsuarios();
    }
});

/* =========================================================
   AUTENTICAÇÃO
========================================================= */

function iniciarUsuario(uid) {
    if (unsubscribeCurrentUser) {
        unsubscribeCurrentUser();
    }

    unsubscribeCurrentUser = onSnapshot(
        doc(db, COLLECTION_USERS, uid),
        snapshot => {
            if (!snapshot.exists()) {
                currentUserData = null;
                applyPermissions();
                return;
            }

            currentUserData = snapshot.data();

            iniciarPermissoes();
            applyPermissions();

            if (isAdmin()) {
                carregarUsuarios();
            }

        },
        error => {
            console.error("Erro ao carregar perfil:", error);
        }
    );
}

/* =========================================================
   INICIALIZAÇÃO
========================================================= */

onAuthStateChanged(auth, user => {
    currentUser = user;

    if (!user) {
        currentUserData = null;

        if (unsubscribeCurrentUser) {
            unsubscribeCurrentUser();
            unsubscribeCurrentUser = null;
        }

        if (unsubscribePermissions) {
            unsubscribePermissions();
            unsubscribePermissions = null;
        }

        applyPermissions();
        return;
    }

    iniciarUsuario(user.uid);
});

/* =========================================================
   EXPORTAR FUNÇÕES
========================================================= */

window.OMDAUsers = {
    carregarUsuarios,
    editarUsuario,
    salvarUsuario,
    salvarPermissoes,
    fecharModal,
    applyPermissions
};

console.log("[OMDA] User Service iniciado.");
