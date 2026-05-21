const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 3000;

app.use(express.static(__dirname));

app.get('/', (req, res) => {
    res.sendFile(__dirname + '/index.html');
});

// Teams grouped by League
const LEAGUES = {
    "Premier League": [
        { name: "Arsenal", rating: 88 },
        { name: "Chelsea", rating: 82 },
        { name: "Man City", rating: 90 },
        { name: "Liverpool", rating: 87 }
    ],
    "La Liga": [
        { name: "Real Madrid", rating: 91 },
        { name: "Barcelona", rating: 88 },
        { name: "Atletico Madrid", rating: 84 },
        { name: "Real Sociedad", rating: 80 }
    ]
};

let matches = [];
let matchMinute = 0;
let isMatchRunning = false;
let timeToNextRound = 15; // 15 seconds countdown between rounds

function generateFixtures() {
    matches = [
        createMatch("Premier League", LEAGUES["Premier League"][0], LEAGUES["Premier League"][1], "M1"),
        createMatch("Premier League", LEAGUES["Premier League"][2], LEAGUES["Premier League"][3], "M2"),
        createMatch("La Liga", LEAGUES["La Liga"][0], LEAGUES["La Liga"][1], "M3"),
        createMatch("La Liga", LEAGUES["La Liga"][2], LEAGUES["La Liga"][3], "M4")
    ];
}

function createMatch(league, home, away, id) {
    // Calculate 1X2 Odds based on ratings
    const ratingDiff = home.rating - away.rating;
    let homeWinProb = 0.38 + (ratingDiff * 0.02);
    let awayWinProb = 0.34 - (ratingDiff * 0.02);
    let drawProb = 1 - homeWinProb - awayWinProb;

    const homeOdds = Math.max(1.15, parseFloat((1 / homeWinProb).toFixed(2)));
    const awayOdds = Math.max(1.15, parseFloat((1 / awayWinProb).toFixed(2)));
    const drawOdds = Math.max(2.00, parseFloat((1 / drawProb).toFixed(2)));

    return {
        id,
        league,
        home: home.name,
        away: away.name,
        homeScore: 0,
        awayScore: 0,
        odds: {
            // 1X2
            "1": homeOdds,
            "X": drawOdds,
            "2": awayOdds,
            // Double Chance
            "1X": parseFloat((1 / (homeWinProb + drawProb)).toFixed(2)),
            "12": parseFloat((1 / (homeWinProb + awayWinProb)).toFixed(2)),
            "X2": parseFloat((1 / (drawProb + awayWinProb)).toFixed(2)),
            // Over / Under 2.5
            "O2.5": parseFloat((1.75 + Math.random() * 0.5).toFixed(2)),
            "U2.5": parseFloat((1.75 + Math.random() * 0.5).toFixed(2))
        },
        events: [],
        radar: { ballX: 50, attackingTeam: 'none', pressure: 0 } // For 2D visual field
    };
}

function runMatchTick() {
    matchMinute += 3; // Advance game by 3 minutes each second

    matches.forEach(match => {
        // Simulating attacking momentum (-100 to 100 for field positions)
        const chance = Math.random();
        if (chance < 0.45) {
            match.radar.attackingTeam = 'home';
            match.radar.ballX = Math.floor(55 + Math.random() * 35); // Ball moves right
        } else if (chance < 0.90) {
            match.radar.attackingTeam = 'away';
            match.radar.ballX = Math.floor(10 + Math.random() * 35); // Ball moves left
        } else {
            match.radar.attackingTeam = 'none';
            match.radar.ballX = 50; // Central midfield play
        }

        // Inside the box scoring danger events
        if (match.radar.ballX > 80 && Math.random() < 0.12) {
            match.homeScore++;
            match.events.unshift(`⚽ GOAL! ${match.home} scores! (${matchMinute}')`);
        } else if (match.radar.ballX < 20 && Math.random() < 0.12) {
            match.awayScore++;
            match.events.unshift(`⚽ GOAL! ${match.away} scores! (${matchMinute}')`);
        } else if (Math.random() < 0.08) {
            // Random match action events
            const commentary = [
                "🟨 Yellow Card issued for a tactical foul.",
                "🧤 Spectacular save by the goalkeeper!",
                "🏳️ Corner kick awarded.",
                "❌ Shot off target, flying over the crossbar."
            ];
            const randomMsg = commentary[Math.floor(Math.random() * commentary.length)];
            match.events.unshift(`${matchMinute}' - ${randomMsg}`);
        }
    });

    if (matchMinute >= 90) {
        isMatchRunning = false;
        matchMinute = 90;
        io.emit('match-ended', matches);
        startCountdown();
    } else {
        io.emit('match-update', { matches, minute: matchMinute });
        setTimeout(runMatchTick, 1000);
    }
}

function startCountdown() {
    timeToNextRound = 15;
    const counter = setInterval(() => {
        timeToNextRound--;
        io.emit('countdown', timeToNextRound);
        if (timeToNextRound <= 0) {
            clearInterval(counter);
            generateFixtures();
            matchMinute = 0;
            isMatchRunning = true;
            io.emit('match-started', matches);
            runMatchTick();
        }
    }, 1000);
}

// Client Web Connection Logic
io.on('connection', (socket) => {
    if (matches.length === 0) generateFixtures();
    
    // Send immediate initial state to user
    socket.emit('init', {
        matches,
        minute: matchMinute,
        isMatchRunning,
        countdown: timeToNextRound
    });

    // Check custom user bet slips
    socket.on('submit-betslip', (betSlip) => {
        // Store slip logic if needed, processed natively on frontend upon match-ended signal
    });
});

server.listen(PORT, () => {
    console.log(`Soccer Engine alive on port ${PORT}`);
});
