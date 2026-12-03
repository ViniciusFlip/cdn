
// ======================================================
// OMDA — USERS CRUD + ROLE PERMISSIONS
// Serviço independente para todas as páginas
// ======================================================

import {
    collection,
    getDocs,
    doc,
    getDoc,
    updateDoc,
    setDoc,
    onSnapshot,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

// Importa a configuração original do OMDA.
// auth e db devem ser exportados por firebase/config.js.
import {
    auth,
    db
} from "https://omdafansubs.com.br/firebase/config.js";

(() => {

    "use strict";

    // ==================================================
    // CONFIGURAÇÕES
    // ==================================================

    const COLLECTION = "users";
    const CONFIG_ID = "__role_permissions__";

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

    let usuariosCache = [];
    let carregandoUsuarios = false;
    let ultimaLista = null;

    let usuarioAtual = null;
    let cargoAtual = null;
    let permissoesCargo = { ...DEFAULT_PERMISSIONS };

    let unsubscribeUsuario = null;
    let unsubscribePermissoes = null;

    let observer = null;

    // ==================================================
    // UTILITÁRIOS
    // ==================================================

    function escapar(valor = "") {

        return String(valor).replace(/[&<>"']/g, char => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#039;"
        })[char]);

    }

    function usuarioPodeGerenciar() {

        return ["admin", "sysops"].includes(cargoAtual);

    }

    function obterPermissoesPadrao() {

        return {
            developer: ["tester"]
        };

    }

    // ==================================================
    // SISTEMA DE PERMISSÕES HTML
    // ==================================================

    function aplicarPermissoesHTML() {

        const autorizado = Boolean(
            usuarioAtual &&
            cargoAtual
        );

        // Elementos com permissões específicas
        document.querySelectorAll("[data-permission]").forEach(elemento => {

            const permissao = elemento.dataset.permission;

            const cargosPermitidos =
                permissoesCargo[permissao] || [];

            const permitido =
                autorizado &&
                cargosPermitidos.includes(cargoAtual);

            elemento.hidden = !permitido;

        });

        // Elementos exclusivos de administração
        document.querySelectorAll("[data-admin-only]").forEach(elemento => {

            elemento.hidden = !(
                autorizado &&
                usuarioPodeGerenciar()
            );

        });

    }

    // ==================================================
    // OBSERVAR PERMISSÕES EM TODAS AS PÁGINAS
    // ==================================================

    function iniciarObservadorGlobal() {

        if (observer || !document.body) return;

        observer = new MutationObserver(() => {

            aplicarPermissoesHTML();

            inicializarCRUD();

        });

        observer.observe(document.body, {
            childList: true,
            subtree: true
        });

        aplicarPermissoesHTML();

    }

    // ==================================================
    // AUTENTICAÇÃO E CARGO DO USUÁRIO
    // ==================================================

    function iniciarMonitoramentoUsuario(firebaseUser) {

        if (unsubscribeUsuario) {
            unsubscribeUsuario();
            unsubscribeUsuario = null;
        }

        if (unsubscribePermissoes) {
            unsubscribePermissoes();
            unsubscribePermissoes = null;
        }

        usuarioAtual = null;
        cargoAtual = null;
        permissoesCargo = obterPermissoesPadrao();

        aplicarPermissoesHTML();

        if (!firebaseUser) return;

        const usuarioRef = doc(
            db,
            COLLECTION,
            firebaseUser.uid
        );

        const permissoesRef = doc(
            db,
            COLLECTION,
            CONFIG_ID
        );

        // Escuta o próprio documento do usuário
        unsubscribeUsuario = onSnapshot(
            usuarioRef,
            snapshot => {

                if (!snapshot.exists()) {

                    usuarioAtual = null;
                    cargoAtual = null;

                    aplicarPermissoesHTML();
                    return;

                }

                const dados = snapshot.data();

                usuarioAtual = firebaseUser;
                cargoAtual = dados.role || "user";

                // Conta inativa não recebe permissões restritas
                if (dados.active !== true) {
                    usuarioAtual = null;
                    cargoAtual = null;
                }

                aplicarPermissoesHTML();

            },
            error => {

                console.error(
                    "OMDA: erro ao monitorar usuário:",
                    error
                );

                usuarioAtual = null;
                cargoAtual = null;

                aplicarPermissoesHTML();

            }
        );

        // Escuta a configuração global de permissões
        unsubscribePermissoes = onSnapshot(
            permissoesRef,
            snapshot => {

                if (!snapshot.exists()) {

                    permissoesCargo = obterPermissoesPadrao();

                } else {

                    const dados = snapshot.data();

                    permissoesCargo = {
                        ...obterPermissoesPadrao(),
                        ...(dados.permissions || {})
                    };

                    // Garante que developer seja sempre um array
                    if (!Array.isArray(permissoesCargo.developer)) {
                        permissoesCargo.developer = ["tester"];
                    }

                }

                aplicarPermissoesHTML();

                carregarConfiguracaoPermissoes();

            },
            error => {

                console.error(
                    "OMDA: erro ao carregar permissões:",
                    error
                );

                permissoesCargo = obterPermissoesPadrao();

                aplicarPermissoesHTML();

            }
        );

    }

    // ==================================================
    // CRUD — CARREGAR USUÁRIOS
    // ==================================================

    async function carregarUsuarios() {

        const usersList = document.getElementById("usersList");

        if (!usersList || carregandoUsuarios) return;

        carregandoUsuarios = true;

        usersList.innerHTML = `
            <tr>
                <td colspan="6" class="p-6 text-center text-zinc-400">
                    Carregando usuários...
                </td>
            </tr>
        `;

        try {

            const snapshot = await getDocs(
                collection(db, COLLECTION)
            );

            usuariosCache = snapshot.docs

                // Ignora o documento de configuração
                .filter(item => item.id !== CONFIG_ID)

                .map(item => ({
                    ...item.data(),
                    documentId: item.id
                }));

            usuariosCache.sort((a, b) => {

                const dataA = a.createdAt?.toMillis?.() || 0;
                const dataB = b.createdAt?.toMillis?.() || 0;

                return dataB - dataA;

            });

            renderizarUsuarios();

        } catch (error) {

            console.error(
                "OMDA: erro ao carregar usuários:",
                error
            );

            usersList.innerHTML = `
                <tr>
                    <td colspan="6" class="p-6 text-center text-red-400">
                        Erro ao carregar usuários.
                    </td>
                </tr>
            `;

        } finally {

            carregandoUsuarios = false;

        }

    }

    // ==================================================
    // CRUD — RENDERIZAR
    // ==================================================

    function renderizarUsuarios() {

        const usersList = document.getElementById("usersList");

        if (!usersList) return;

        if (!usuariosCache.length) {

            usersList.innerHTML = `
                <tr>
                    <td colspan="6" class="p-6 text-center text-zinc-400">
                        Nenhum usuário encontrado.
                    </td>
                </tr>
            `;

            return;

        }

        usersList.innerHTML = usuariosCache.map(user => {

            const nome = user.name || user.email || "Usuário";
            const inicial = escapar(nome.charAt(0).toUpperCase());
            const ativo = user.active === true;

            return `
                <tr class="hover:bg-white/5 transition">

                    <td class="px-6 py-4">
                        <div class="flex items-center gap-3">

                            ${
                                user.photoURL
                                ? `
                                    <img
                                        src="${escapar(user.photoURL)}"
                                        class="w-10 h-10 rounded-xl object-cover"
                                        alt=""
                                    >
                                `
                                : `
                                    <div class="w-10 h-10 rounded-xl bg-[#5864be] text-white flex items-center justify-center font-semibold">
                                        ${inicial}
                                    </div>
                                `
                            }

                            <span class="font-medium">
                                ${escapar(nome)}
                            </span>

                        </div>
                    </td>

                    <td class="px-6 py-4 text-zinc-400">
                        ${escapar(user.email || "—")}
                    </td>

                    <td class="px-6 py-4">
                        ${escapar(user.role || "user")}
                    </td>

                    <td class="px-6 py-4">
                        ${escapar(String(user.downloads ?? 0))}
                    </td>

                    <td class="px-6 py-4">
                        <span class="px-3 py-1 rounded-full text-xs ${
                            ativo
                                ? "bg-green-500/20 text-green-400"
                                : "bg-red-500/20 text-red-400"
                        }">
                            ${ativo ? "Ativo" : "Inativo"}
                        </span>
                    </td>

                    <td class="px-6 py-4">
                        <div class="flex justify-end gap-2">

                            <button
                                type="button"
                                data-edit-user="${escapar(user.documentId)}"
                                class="px-3 py-2 rounded-lg bg-zinc-700 hover:bg-zinc-600">
                                Editar
                            </button>

                            <button
                                type="button"
                                data-toggle-user="${escapar(user.documentId)}"
                                class="px-3 py-2 rounded-lg ${
                                    ativo
                                        ? "bg-red-500/20 text-red-400 hover:bg-red-500/30"
                                        : "bg-green-500/20 text-green-400 hover:bg-green-500/30"
                                }">
                                ${ativo ? "Banir" : "Ativar"}
                            </button>

                        </div>
                    </td>

                </tr>
            `;

        }).join("");

        window.lucide?.createIcons();

    }

    // ==================================================
    // CRUD — EVENTOS DA LISTA
    // ==================================================

    function configurarEventosUsuarios() {

        const usersList = document.getElementById("usersList");

        if (!usersList || usersList.dataset.eventsReady === "true") {
            return;
        }

        usersList.dataset.eventsReady = "true";

        usersList.addEventListener("click", event => {

            const editar = event.target.closest("[data-edit-user]");
            const toggle = event.target.closest("[data-toggle-user]");

            if (editar) {
                abrirEdicaoUsuario(editar.dataset.editUser);
            }

            if (toggle) {
                alternarStatusUsuario(toggle.dataset.toggleUser);
            }

        });

    }

    // ==================================================
    // CRUD — ABRIR EDIÇÃO
    // ==================================================

    function abrirEdicaoUsuario(documentId) {

        if (!usuarioPodeGerenciar()) {
            alert("Você não tem permissão para editar usuários.");
            return;
        }

        const user = usuariosCache.find(
            item => item.documentId === documentId
        );

        if (!user) return;

        const modal = document.getElementById("userEditModal");

        if (!modal) {
            console.error("OMDA: modal não encontrado.");
            return;
        }

        const campoUid = document.getElementById("editUserUid");
        const campoNome = document.getElementById("editUserName");
        const campoEmail = document.getElementById("editUserEmail");
        const campoRole = document.getElementById("editUserRole");
        const campoActive = document.getElementById("editUserActive");

        if (
            !campoUid ||
            !campoNome ||
            !campoEmail ||
            !campoRole ||
            !campoActive
        ) {
            console.error("OMDA: campos do modal não encontrados.");
            return;
        }

        campoUid.value = documentId;
        campoNome.value = user.name || "";
        campoEmail.value = user.email || "";

        // Compatibilidade com cargos antigos
        if (!Array.from(campoRole.options).some(option => option.value === (user.role || "user"))) {
            const option = document.createElement("option");
            option.value = user.role;
            option.textContent = user.role;
            campoRole.appendChild(option);
        }

        campoRole.value = user.role || "user";
        campoActive.checked = user.active === true;

        modal.classList.remove("hidden");
        modal.classList.add("flex");

        window.lucide?.createIcons();

    }

    // ==================================================
    // CRUD — MODAL
    // ==================================================

    function configurarModal() {

        const modal = document.getElementById("userEditModal");
        const form = document.getElementById("userEditForm");

        if (!modal || !form || modal.dataset.eventsReady === "true") {
            return;
        }

        modal.dataset.eventsReady = "true";

        document.getElementById("closeUserModal")
            ?.addEventListener("click", fecharModal);

        document.getElementById("cancelUserEdit")
            ?.addEventListener("click", fecharModal);

        modal.addEventListener("click", event => {

            if (event.target === modal) {
                fecharModal();
            }

        });

        form.addEventListener("submit", salvarUsuario);

        document.addEventListener("keydown", event => {

            if (event.key === "Escape") {
                fecharModal();
            }

        });

    }

    function fecharModal() {

        const modal = document.getElementById("userEditModal");

        if (!modal) return;

        modal.classList.add("hidden");
        modal.classList.remove("flex");

    }

    // ==================================================
    // CRUD — SALVAR USUÁRIO
    // ==================================================

    async function salvarUsuario(event) {

        event.preventDefault();

        if (!usuarioPodeGerenciar()) {
            alert("Você não tem permissão para editar usuários.");
            return;
        }

        const button = document.getElementById("saveUserEdit");
        const documentId = document.getElementById("editUserUid").value;

        if (!documentId || !button) return;

        const nome = document.getElementById("editUserName").value.trim();
        const email = document.getElementById("editUserEmail").value.trim();
        const role = document.getElementById("editUserRole").value;
        const active = document.getElementById("editUserActive").checked;

        if (!nome || !email) {
            alert("Preencha o nome e o email.");
            return;
        }

        const textoOriginal = button.textContent;

        button.disabled = true;
        button.textContent = "Salvando...";

        try {

            await updateDoc(
                doc(db, COLLECTION, documentId),
                {
                    name: nome,
                    email: email,
                    role,
                    active
                }
            );

            fecharModal();

            await carregarUsuarios();

        } catch (error) {

            console.error("OMDA: erro ao atualizar usuário:", error);
            alert("Não foi possível atualizar o usuário.");

        } finally {

            button.disabled = false;
            button.textContent = textoOriginal;

        }

    }

    // ==================================================
    // CRUD — BANIR / REATIVAR
    // ==================================================

    async function alternarStatusUsuario(documentId) {

        if (!usuarioPodeGerenciar()) {
            alert("Você não tem permissão para alterar usuários.");
            return;
        }

        const user = usuariosCache.find(
            item => item.documentId === documentId
        );

        if (!user) return;

        const novoStatus = user.active !== true;

        const confirmacao = confirm(
            novoStatus
                ? `Deseja reativar ${user.name || "este usuário"}?`
                : `Deseja banir ${user.name || "este usuário"}?`
        );

        if (!confirmacao) return;

        try {

            await updateDoc(
                doc(db, COLLECTION, documentId),
                {
                    active: novoStatus
                }
            );

            await carregarUsuarios();

        } catch (error) {

            console.error("OMDA: erro ao alterar status:", error);
            alert("Não foi possível alterar o status do usuário.");

        }

    }

    // ==================================================
    // PERMISSÕES — CARREGAR CONFIGURAÇÃO NO PAINEL
    // ==================================================

    function carregarConfiguracaoPermissoes() {

        const controles = document.querySelectorAll(
            "[data-role-developer]"
        );

        if (!controles.length) return;

        const cargosPermitidos = Array.isArray(
            permissoesCargo.developer
        )
            ? permissoesCargo.developer
            : ["tester"];

        controles.forEach(input => {

            input.checked = cargosPermitidos.includes(
                input.dataset.roleDeveloper
            );

        });

    }

    // ==================================================
    // PERMISSÕES — SALVAR CONFIGURAÇÃO
    // ==================================================

    async function salvarPermissoesCargo() {

        if (!usuarioPodeGerenciar()) {
            alert("Você não tem permissão para alterar permissões.");
            return;
        }

        const button = document.getElementById(
            "saveRolePermissions"
        );

        if (!button) return;

        const cargosPermitidos = Array.from(
            document.querySelectorAll("[data-role-developer]:checked")
        ).map(input => input.dataset.roleDeveloper);

        const textoOriginal = button.textContent;

        button.disabled = true;
        button.textContent = "Salvando...";

        try {

            const configRef = doc(
                db,
                COLLECTION,
                CONFIG_ID
            );

            const novasPermissoes = {
                developer: cargosPermitidos
            };

            await setDoc(
                configRef,
                {
                    permissions: novasPermissoes,
                    updatedAt: serverTimestamp(),
                    updatedBy: usuarioAtual.uid
                },
                {
                    merge: true
                }
            );

            permissoesCargo = {
                ...permissoesCargo,
                ...novasPermissoes
            };

            aplicarPermissoesHTML();

            alert("Permissões atualizadas.");

        } catch (error) {

            console.error(
                "OMDA: erro ao salvar permissões:",
                error
            );

            alert("Não foi possível salvar as permissões.");

        } finally {

            button.disabled = false;
            button.textContent = textoOriginal;

        }

    }

    function configurarEventosPermissoes() {

        const button = document.getElementById(
            "saveRolePermissions"
        );

        if (!button || button.dataset.eventsReady === "true") {
            return;
        }

        button.dataset.eventsReady = "true";

        button.addEventListener(
            "click",
            salvarPermissoesCargo
        );

        carregarConfiguracaoPermissoes();

    }

    // ==================================================
    // INICIALIZAÇÃO DO CRUD
    // ==================================================

    function inicializarCRUD() {

        const usersList = document.getElementById("usersList");

        if (usersList) {

            if (usersList !== ultimaLista) {

                ultimaLista = usersList;

                configurarEventosUsuarios();
                carregarUsuarios();

            } else {

                configurarEventosUsuarios();

            }

            configurarModal();

        } else {

            ultimaLista = null;

        }

        configurarEventosPermissoes();

    }

    // ==================================================
    // INICIALIZAÇÃO GERAL
    // ==================================================

    function iniciar() {

        iniciarObservadorGlobal();

        inicializarCRUD();

        onAuthStateChanged(auth, firebaseUser => {

            iniciarMonitoramentoUsuario(firebaseUser);

        });

        console.log(
            "OMDA: Users CRUD e permissões independentes iniciados."
        );

    }

    // ==================================================
    // API GLOBAL
    // ==================================================

    window.UsersCRUD = {
        carregar: carregarUsuarios,
        editar: abrirEdicaoUsuario,
        status: alternarStatusUsuario,
        fechar: fecharModal,
        aplicarPermissoes: aplicarPermissoesHTML
    };

    // Compatibilidade com chamada antiga
    window.carregarUsuarios = carregarUsuarios;

    if (document.readyState === "loading") {

        document.addEventListener("DOMContentLoaded", iniciar, {
            once: true
        });

    } else {

        iniciar();

    }

})();
