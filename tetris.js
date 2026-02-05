const canvas = document.getElementById('tetris');
const ctx = canvas.getContext('2d');
const nextCanvas = document.getElementById('next');
const nextCtx = nextCanvas.getContext('2d');

const ROWS = 20;
const COLS = 12;
const BLOCK_SIZE = 20;
const COLORS = [
    null,
    '#FF0D72', // I
    '#0DC2FF', // J
    '#0DFF72', // L
    '#F538FF', // O
    '#FF8E0D', // S
    '#FFE138', // T
    '#3877FF'  // Z
];

const SHAPES = [
    [],
    [[1, 1, 1, 1]], // I
    [[1, 0, 0], [1, 1, 1]], // J
    [[0, 0, 1], [1, 1, 1]], // L
    [[1, 1], [1, 1]], // O
    [[0, 1, 1], [1, 1, 0]], // S
    [[0, 1, 0], [1, 1, 1]], // T
    [[1, 1, 0], [0, 1, 1]]  // Z
];

let board = [];
let score = 0;
let lines = 0;
let level = 1;
let gameOver = false;
let isPaused = false;
let gameLoop = null;
let currentPiece = null;
let nextPiece = null;
let dropCounter = 0;
let dropInterval = 1000;
let lastTime = 0;

function initBoard() {
    board = Array.from({ length: ROWS }, () => Array(COLS).fill(0));
}

function drawBlock(ctx, x, y, color) {
    ctx.fillStyle = color;
    ctx.fillRect(x * BLOCK_SIZE, y * BLOCK_SIZE, BLOCK_SIZE, BLOCK_SIZE);
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 1;
    ctx.strokeRect(x * BLOCK_SIZE, y * BLOCK_SIZE, BLOCK_SIZE, BLOCK_SIZE);
}

function drawBoard() {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    for (let row = 0; row < ROWS; row++) {
        for (let col = 0; col < COLS; col++) {
            if (board[row][col]) {
                drawBlock(ctx, col, row, COLORS[board[row][col]]);
            }
        }
    }
}

function drawPiece(piece, offsetX = 0, offsetY = 0, context = ctx) {
    piece.shape.forEach((row, y) => {
        row.forEach((value, x) => {
            if (value) {
                drawBlock(context, piece.x + x + offsetX, piece.y + y + offsetY, COLORS[piece.type]);
            }
        });
    });
}

function createPiece() {
    const type = Math.floor(Math.random() * 7) + 1;
    return {
        shape: SHAPES[type],
        type: type,
        x: Math.floor(COLS / 2) - Math.floor(SHAPES[type][0].length / 2),
        y: 0
    };
}

function collide(piece, offsetX = 0, offsetY = 0) {
    for (let y = 0; y < piece.shape.length; y++) {
        for (let x = 0; x < piece.shape[y].length; x++) {
            if (piece.shape[y][x]) {
                const newX = piece.x + x + offsetX;
                const newY = piece.y + y + offsetY;

                if (newX < 0 || newX >= COLS || newY >= ROWS) {
                    return true;
                }

                if (newY >= 0 && board[newY][newX]) {
                    return true;
                }
            }
        }
    }
    return false;
}

function merge() {
    currentPiece.shape.forEach((row, y) => {
        row.forEach((value, x) => {
            if (value) {
                const boardY = currentPiece.y + y;
                const boardX = currentPiece.x + x;
                if (boardY >= 0) {
                    board[boardY][boardX] = currentPiece.type;
                }
            }
        });
    });
}

function rotate(piece) {
    const rotated = piece.shape[0].map((_, i) =>
        piece.shape.map(row => row[i]).reverse()
    );

    const previousShape = piece.shape;
    piece.shape = rotated;

    let offset = 0;
    while (collide(piece, offset)) {
        offset = offset > 0 ? -(offset + 1) : -offset + 1;
        if (Math.abs(offset) > piece.shape[0].length) {
            piece.shape = previousShape;
            return;
        }
    }
    piece.x += offset;
}

function clearLines() {
    let linesCleared = 0;

    outer: for (let row = ROWS - 1; row >= 0; row--) {
        for (let col = 0; col < COLS; col++) {
            if (!board[row][col]) {
                continue outer;
            }
        }

        board.splice(row, 1);
        board.unshift(Array(COLS).fill(0));
        linesCleared++;
        row++;
    }

    if (linesCleared > 0) {
        lines += linesCleared;
        score += linesCleared * 100 * level;
        level = Math.floor(lines / 10) + 1;
        dropInterval = Math.max(100, 1000 - (level - 1) * 100);
        updateScore();
    }
}

function drop() {
    if (!collide(currentPiece, 0, 1)) {
        currentPiece.y++;
    } else {
        merge();
        clearLines();
        currentPiece = nextPiece;
        nextPiece = createPiece();

        if (collide(currentPiece)) {
            gameOver = true;
            stopGame();
            alert('게임 오버! 점수: ' + score);
        }

        drawNextPiece();
    }
}

function hardDrop() {
    while (!collide(currentPiece, 0, 1)) {
        currentPiece.y++;
        score += 2;
    }
    updateScore();
    drop();
}

function moveLeft() {
    if (!collide(currentPiece, -1, 0)) {
        currentPiece.x--;
    }
}

function moveRight() {
    if (!collide(currentPiece, 1, 0)) {
        currentPiece.x++;
    }
}

function moveDown() {
    if (!collide(currentPiece, 0, 1)) {
        currentPiece.y++;
        score += 1;
        updateScore();
    }
}

function updateScore() {
    document.getElementById('score').textContent = score;
    document.getElementById('level').textContent = level;
    document.getElementById('lines').textContent = lines;
}

function drawNextPiece() {
    nextCtx.fillStyle = '#000';
    nextCtx.fillRect(0, 0, nextCanvas.width, nextCanvas.height);

    if (nextPiece) {
        const offsetX = (4 - nextPiece.shape[0].length) / 2;
        const offsetY = (4 - nextPiece.shape.length) / 2;

        nextPiece.shape.forEach((row, y) => {
            row.forEach((value, x) => {
                if (value) {
                    drawBlock(nextCtx, x + offsetX, y + offsetY, COLORS[nextPiece.type]);
                }
            });
        });
    }
}

function drawGhostPiece() {
    if (!currentPiece) return;

    let ghostY = currentPiece.y;
    while (!collide(currentPiece, 0, ghostY - currentPiece.y + 1)) {
        ghostY++;
    }

    ctx.globalAlpha = 0.3;
    currentPiece.shape.forEach((row, y) => {
        row.forEach((value, x) => {
            if (value) {
                drawBlock(ctx, currentPiece.x + x, ghostY + y, COLORS[currentPiece.type]);
            }
        });
    });
    ctx.globalAlpha = 1.0;
}

function update(time = 0) {
    if (isPaused || gameOver) return;

    const deltaTime = time - lastTime;
    lastTime = time;
    dropCounter += deltaTime;

    if (dropCounter > dropInterval) {
        drop();
        dropCounter = 0;
    }

    drawBoard();
    if (currentPiece) {
        drawGhostPiece();
        drawPiece(currentPiece);
    }

    gameLoop = requestAnimationFrame(update);
}

function startGame() {
    if (gameLoop) return;

    initBoard();
    score = 0;
    lines = 0;
    level = 1;
    dropInterval = 1000;
    gameOver = false;
    isPaused = false;
    dropCounter = 0;
    lastTime = 0;

    currentPiece = createPiece();
    nextPiece = createPiece();

    updateScore();
    drawNextPiece();

    gameLoop = requestAnimationFrame(update);
    document.getElementById('startBtn').disabled = true;
}

function stopGame() {
    if (gameLoop) {
        cancelAnimationFrame(gameLoop);
        gameLoop = null;
    }
    document.getElementById('startBtn').disabled = false;
}

function resetGame() {
    stopGame();
    initBoard();
    drawBoard();
    nextCtx.fillStyle = '#000';
    nextCtx.fillRect(0, 0, nextCanvas.width, nextCanvas.height);
    score = 0;
    lines = 0;
    level = 1;
    updateScore();
    currentPiece = null;
    nextPiece = null;
    gameOver = false;
    isPaused = false;
}

function togglePause() {
    if (gameOver || !gameLoop) return;

    isPaused = !isPaused;
    if (!isPaused) {
        lastTime = performance.now();
        gameLoop = requestAnimationFrame(update);
    }
}

document.addEventListener('keydown', (e) => {
    if (gameOver || isPaused) {
        if (e.key === 'p' || e.key === 'P') {
            togglePause();
        }
        return;
    }

    if (!currentPiece) return;

    switch(e.key) {
        case 'ArrowLeft':
            moveLeft();
            break;
        case 'ArrowRight':
            moveRight();
            break;
        case 'ArrowDown':
            moveDown();
            break;
        case 'ArrowUp':
            rotate(currentPiece);
            break;
        case ' ':
            e.preventDefault();
            hardDrop();
            break;
        case 'p':
        case 'P':
            togglePause();
            break;
    }

    drawBoard();
    drawGhostPiece();
    drawPiece(currentPiece);
});

document.getElementById('startBtn').addEventListener('click', startGame);
document.getElementById('resetBtn').addEventListener('click', resetGame);
document.getElementById('pauseBtn').addEventListener('click', togglePause);

// Mobile touch controls
document.getElementById('leftBtn').addEventListener('touchstart', (e) => {
    e.preventDefault();
    moveLeft();
    drawBoard();
    if (currentPiece) {
        drawGhostPiece();
        drawPiece(currentPiece);
    }
});

document.getElementById('rightBtn').addEventListener('touchstart', (e) => {
    e.preventDefault();
    moveRight();
    drawBoard();
    if (currentPiece) {
        drawGhostPiece();
        drawPiece(currentPiece);
    }
});

document.getElementById('downBtn').addEventListener('touchstart', (e) => {
    e.preventDefault();
    moveDown();
    drawBoard();
    if (currentPiece) {
        drawGhostPiece();
        drawPiece(currentPiece);
    }
});

document.getElementById('rotateBtn').addEventListener('touchstart', (e) => {
    e.preventDefault();
    if (currentPiece) {
        rotate(currentPiece);
        drawBoard();
        drawGhostPiece();
        drawPiece(currentPiece);
    }
});

document.getElementById('dropBtn').addEventListener('touchstart', (e) => {
    e.preventDefault();
    hardDrop();
});

// Update pause overlay
function updatePauseOverlay() {
    const overlay = document.getElementById('pauseOverlay');
    if (isPaused) {
        overlay.style.display = 'flex';
    } else {
        overlay.style.display = 'none';
    }
}

// Override togglePause to update overlay
const originalTogglePause = togglePause;
togglePause = function() {
    if (gameOver || !gameLoop && !isPaused) return;

    isPaused = !isPaused;
    updatePauseOverlay();

    if (!isPaused) {
        lastTime = performance.now();
        gameLoop = requestAnimationFrame(update);
    }
};

// Swipe controls for mobile
let touchStartX = 0;
let touchStartY = 0;
let touchStartTime = 0;

canvas.addEventListener('touchstart', (e) => {
    touchStartX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;
    touchStartTime = Date.now();
    e.preventDefault();
});

canvas.addEventListener('touchend', (e) => {
    if (!currentPiece || isPaused || gameOver) return;

    const touchEndX = e.changedTouches[0].clientX;
    const touchEndY = e.changedTouches[0].clientY;
    const touchEndTime = Date.now();

    const deltaX = touchEndX - touchStartX;
    const deltaY = touchEndY - touchStartY;
    const deltaTime = touchEndTime - touchStartTime;

    const minSwipeDistance = 30;

    if (deltaTime < 200 && Math.abs(deltaX) < 10 && Math.abs(deltaY) < 10) {
        // Tap - rotate
        rotate(currentPiece);
    } else if (Math.abs(deltaX) > Math.abs(deltaY) && Math.abs(deltaX) > minSwipeDistance) {
        // Horizontal swipe
        if (deltaX > 0) {
            moveRight();
        } else {
            moveLeft();
        }
    } else if (deltaY > minSwipeDistance) {
        // Swipe down - hard drop
        hardDrop();
    }

    drawBoard();
    if (currentPiece) {
        drawGhostPiece();
        drawPiece(currentPiece);
    }
    e.preventDefault();
});

initBoard();
drawBoard();
