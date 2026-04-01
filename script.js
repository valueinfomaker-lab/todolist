import { initializeApp } from "https://www.gstatic.com/firebasejs/12.11.0/firebase-app.js";
import { getAnalytics, isSupported as isAnalyticsSupported } from "https://www.gstatic.com/firebasejs/12.11.0/firebase-analytics.js";
import {
  get,
  getDatabase,
  push,
  ref,
  remove,
  update,
} from "https://www.gstatic.com/firebasejs/12.11.0/firebase-database.js";

const STORAGE_KEY = "todo-app-items-v1";

const firebaseConfig = {
  apiKey: "AIzaSyBG3Fk2RxhFg7nBWBa0XQcxBYaw2FNo960",
  authDomain: "todo-df361.firebaseapp.com",
  projectId: "todo-df361",
  storageBucket: "todo-df361.firebasestorage.app",
  messagingSenderId: "286111971086",
  appId: "1:286111971086:web:ed3dc2795ae4b53559495f",
  measurementId: "G-KMVPN8LET8",
  databaseURL: "https://todo-df361-default-rtdb.firebaseio.com/",
};

const firebaseApp = initializeApp(firebaseConfig);
const db = getDatabase(firebaseApp);
const todosRef = ref(db, "todos");
isAnalyticsSupported()
  .then((supported) => {
    if (supported) {
      getAnalytics(firebaseApp);
    }
  })
  .catch(() => {
    // Ignore analytics init errors in unsupported environments.
  });

const todoForm = document.getElementById("todoForm");
const todoInput = document.getElementById("todoInput");
const todoStartDateInput = document.getElementById("todoStartDateInput");
const todoDueDateInput = document.getElementById("todoDueDateInput");
const todoWeekInput = document.getElementById("todoWeekInput");
const viewWeekInput = document.getElementById("viewWeekInput");
const syncButton = document.getElementById("syncButton");
const syncStatus = document.getElementById("syncStatus");
const todoList = document.getElementById("todoList");
const emptyState = document.getElementById("emptyState");
const itemTemplate = document.getElementById("todoItemTemplate");
const filterButtons = Array.from(document.querySelectorAll(".filter-btn"));

let todos = [];
let currentFilter = "all";
let currentWeek = getCurrentWeekString();

function loadTodosFromLocal() {
  const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
  if (!Array.isArray(parsed)) {
    return [];
  }
  return parsed
    .filter((item) => item && typeof item.id === "string" && typeof item.text === "string")
    .map((item) => ({
      id: item.id,
      text: item.text.trim(),
      completed: Boolean(item.completed),
      week: typeof item.week === "string" ? item.week : "",
      startDate: typeof item.startDate === "string" ? item.startDate : "",
      dueDate: typeof item.dueDate === "string" ? item.dueDate : "",
      createdAt: typeof item.createdAt === "number" ? item.createdAt : Date.now(),
    }))
    .filter((item) => item.text.length > 0);
}

function saveTodos() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(todos));
}

async function loadTodosFromFirebase() {
  const snapshot = await get(todosRef);
  const value = snapshot.val() || {};
  todos = Object.entries(value)
    .map(([id, data]) => {
      return {
        id,
        text: typeof data.text === "string" ? data.text.trim() : "",
        completed: Boolean(data.completed),
        week: typeof data.week === "string" ? data.week : "",
        startDate: typeof data.startDate === "string" ? data.startDate : "",
        dueDate: typeof data.dueDate === "string" ? data.dueDate : "",
        createdAt: typeof data.createdAt === "number" ? data.createdAt : Date.now(),
      };
    })
    .filter((item) => item.text.length > 0)
    .sort((a, b) => b.createdAt - a.createdAt);
  saveTodos();
}

function setSyncStatus(text) {
  syncStatus.textContent = text;
}

function formatFirebaseError(error) {
  const code = error?.code ? String(error.code) : "unknown";
  const message = error?.message ? String(error.message) : "unknown";
  return `${code} | ${message}`;
}

async function withTimeout(taskPromise, ms = 8000) {
  let timeoutId;
  const timeoutPromise = new Promise((_, reject) => {
    timeoutId = setTimeout(() => {
      reject(new Error("firebase-timeout"));
    }, ms);
  });
  try {
    return await Promise.race([taskPromise, timeoutPromise]);
  } finally {
    clearTimeout(timeoutId);
  }
}

async function refreshTodosFromFirebase() {
  setSyncStatus("Firebase에서 목록을 불러오는 중...");
  await withTimeout(loadTodosFromFirebase(), 8000);
  renderTodos();
  setSyncStatus("Firebase 동기화 완료");
}

function getVisibleTodos() {
  let weeklyTodos = todos.filter((todo) => (todo.week || "") === currentWeek);
  if (currentFilter === "active") {
    weeklyTodos = weeklyTodos.filter((todo) => !todo.completed);
  }
  if (currentFilter === "completed") {
    weeklyTodos = weeklyTodos.filter((todo) => todo.completed);
  }
  return weeklyTodos;
}

async function createTodo(text, startDate, dueDate, week) {
  const trimmed = text.trim();
  if (!trimmed) {
    return false;
  }
  if (!week) {
    return false;
  }
  if (startDate && dueDate && startDate > dueDate) {
    return false;
  }
  await push(todosRef, {
    text: trimmed,
    completed: false,
    week,
    startDate,
    dueDate,
    createdAt: Date.now(),
  });
  await loadTodosFromFirebase();
  renderTodos();
  return true;
}

async function updateTodo(todoId, nextText, nextStartDate, nextDueDate, nextWeek) {
  const trimmed = nextText.trim();
  if (!trimmed) {
    return false;
  }
  if (!nextWeek) {
    return false;
  }
  if (nextStartDate && nextDueDate && nextStartDate > nextDueDate) {
    return false;
  }
  await update(ref(db, `todos/${todoId}`), {
    text: trimmed,
    week: nextWeek,
    startDate: nextStartDate,
    dueDate: nextDueDate,
  });
  await loadTodosFromFirebase();
  renderTodos();
  return true;
}

async function deleteTodo(todoId) {
  await remove(ref(db, `todos/${todoId}`));
  await loadTodosFromFirebase();
  renderTodos();
}

async function toggleTodo(todoId) {
  const target = todos.find((todo) => todo.id === todoId);
  if (!target) {
    return;
  }
  await update(ref(db, `todos/${todoId}`), {
    completed: !target.completed,
  });
  await loadTodosFromFirebase();
  renderTodos();
}

function setFilter(nextFilter) {
  currentFilter = nextFilter;
  filterButtons.forEach((btn) => {
    btn.classList.toggle("is-active", btn.dataset.filter === currentFilter);
  });
  renderTodos();
}

function renderTodos() {
  const visibleTodos = getVisibleTodos();
  todoList.innerHTML = "";

  visibleTodos.forEach((todo) => {
    const fragment = itemTemplate.content.cloneNode(true);
    const item = fragment.querySelector(".todo-item");
    const toggleInput = fragment.querySelector(".toggle");
    const textInput = fragment.querySelector(".todo-text-input");
    const startDateInput = fragment.querySelector(".start-date-input");
    const dueDateInput = fragment.querySelector(".due-date-input");
    const weekInput = document.createElement("input");
    weekInput.type = "week";
    weekInput.className = "due-date-input";
    weekInput.value = todo.week || currentWeek;
    weekInput.disabled = true;
    dueDateInput.insertAdjacentElement("afterend", weekInput);
    const editBtn = fragment.querySelector(".edit-btn");
    const deleteBtn = fragment.querySelector(".delete-btn");
    let editing = false;

    item.dataset.id = todo.id;
    item.classList.toggle("is-completed", todo.completed);

    toggleInput.checked = todo.completed;
    toggleInput.addEventListener("change", () => {
      toggleTodo(todo.id).catch(console.error);
    });

    textInput.value = todo.text;
    textInput.readOnly = true;
    startDateInput.value = todo.startDate || "";
    startDateInput.disabled = true;
    dueDateInput.value = todo.dueDate || "";
    dueDateInput.disabled = true;

    const commitEdit = async () => {
      if (!editing) {
        return;
      }
      const ok = await updateTodo(
        todo.id,
        textInput.value,
        startDateInput.value,
        dueDateInput.value,
        weekInput.value
      );
      if (!ok) {
        textInput.value = todo.text;
        startDateInput.value = todo.startDate || "";
        dueDateInput.value = todo.dueDate || "";
        weekInput.value = todo.week || currentWeek;
      }
    };

    editBtn.addEventListener("click", () => {
      if (!editing) {
        editing = true;
        textInput.readOnly = false;
        startDateInput.disabled = false;
        dueDateInput.disabled = false;
        weekInput.disabled = false;
        textInput.focus();
        textInput.select();
        editBtn.textContent = "저장";
      } else {
        commitEdit().catch(console.error);
      }
    });

    textInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        commitEdit().catch(console.error);
      }
      if (event.key === "Escape") {
        editing = false;
        textInput.value = todo.text;
        startDateInput.value = todo.startDate || "";
        dueDateInput.value = todo.dueDate || "";
        weekInput.value = todo.week || currentWeek;
        textInput.readOnly = true;
        startDateInput.disabled = true;
        dueDateInput.disabled = true;
        weekInput.disabled = true;
        editBtn.textContent = "수정";
      }
    });

    textInput.addEventListener("blur", () => {
      if (editing) {
        commitEdit().catch(console.error);
      }
      editing = false;
      textInput.readOnly = true;
      startDateInput.disabled = true;
      dueDateInput.disabled = true;
      weekInput.disabled = true;
      editBtn.textContent = "수정";
    });

    deleteBtn.addEventListener("click", () => {
      deleteTodo(todo.id).catch(console.error);
    });
    todoList.appendChild(item);
  });

  emptyState.classList.toggle("is-hidden", visibleTodos.length > 0);
}

function getCurrentWeekString() {
  const now = new Date();
  const date = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
  const day = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((date - yearStart) / 86400000 + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

todoForm.addEventListener("submit", (event) => {
  event.preventDefault();
  createTodo(todoInput.value, todoStartDateInput.value, todoDueDateInput.value, todoWeekInput.value)
    .then((ok) => {
      if (!ok) {
        return;
      }
      todoInput.value = "";
      todoStartDateInput.value = "";
      todoDueDateInput.value = "";
      todoWeekInput.value = currentWeek;
      todoInput.focus();
    })
    .catch((error) => {
      console.error(error);
      alert("Firebase 저장에 실패했습니다. 콘솔 로그를 확인해주세요.");
    });
});

filterButtons.forEach((btn) => {
  btn.addEventListener("click", () => setFilter(btn.dataset.filter));
});

viewWeekInput.addEventListener("change", () => {
  currentWeek = viewWeekInput.value || getCurrentWeekString();
  if (!todoWeekInput.value) {
    todoWeekInput.value = currentWeek;
  }
  renderTodos();
});

todoWeekInput.value = currentWeek;
viewWeekInput.value = currentWeek;

withTimeout(loadTodosFromFirebase(), 8000)
  .then(() => {
    renderTodos();
    setSyncStatus("Firebase 동기화 완료");
  })
  .catch((error) => {
    console.error(error);
    todos = loadTodosFromLocal();
    renderTodos();
    if (error?.message === "firebase-timeout") {
      setSyncStatus("Firebase 응답 지연: 새로고침 버튼 또는 웹서버 실행 필요");
      return;
    }
    setSyncStatus(`Firebase 연결 실패: ${formatFirebaseError(error)}`);
  });

syncButton.addEventListener("click", () => {
  refreshTodosFromFirebase().catch((error) => {
    console.error(error);
    if (error?.message === "firebase-timeout") {
      setSyncStatus("Firebase 새로고침 시간초과: Realtime DB 규칙/웹서버 점검");
      return;
    }
    setSyncStatus(`Firebase 새로고침 실패: ${formatFirebaseError(error)}`);
  });
});
