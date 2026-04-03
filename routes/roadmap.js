// ============================================
// routes/roadmap.js
// Rotas da feature Roadmap de Carreira
// ============================================
const express = require("express");
const router  = express.Router();
const db      = require("../database/db");

const { generateRoadmap }    = require("../services/roadmapGenerator");
const { calculateJobMatch }  = require("../services/matchCalculator");

// Middleware: verifica se o usuário está logado
// Usado em todas as rotas abaixo
function isAuthenticated(req, res, next) {
  if (!req.session.user) {
    return res.status(401).json({ error: "Não autenticado" });
  }
  next();
}

// --------------------------------------------
// GET /api/jobs
// Lista todas as vagas disponíveis
// --------------------------------------------
router.get("/jobs", isAuthenticated, async (req, res) => {
  try {
    const [jobs] = await db.query(
      "SELECT id, title, company, level FROM jobs ORDER BY id"
    );
    res.json(jobs);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --------------------------------------------
// GET /api/roadmap/:jobId
// Gera o roadmap personalizado para uma vaga
// --------------------------------------------
router.get("/roadmap/:jobId", isAuthenticated, async (req, res) => {
  try {
    const roadmap = await generateRoadmap(
      req.session.user.id,
      req.params.jobId
    );
    res.json(roadmap);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --------------------------------------------
// PATCH /api/roadmap/:jobId/skill/:skillId
// Atualiza o status de uma skill no roadmap
// Body: { status: "em_progresso" | "concluido" }
// --------------------------------------------
router.patch("/roadmap/:jobId/skill/:skillId", isAuthenticated, async (req, res) => {
  const { status } = req.body;
  const validStatus = ["nao_iniciado", "em_progresso", "concluido"];

  if (!validStatus.includes(status)) {
    return res.status(400).json({ error: "Status inválido" });
  }

  try {
    await db.query(`
      INSERT INTO user_roadmap_progress (github_id, job_id, skill_id, status, completed_at)
      VALUES (?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE
        status       = VALUES(status),
        completed_at = VALUES(completed_at)
    `, [
      req.session.user.id,
      req.params.jobId,
      req.params.skillId,
      status,
      status === "concluido" ? new Date() : null,
    ]);

    // Retorna o match recalculado após a atualização
    const match = await calculateJobMatch(
      req.session.user.id,
      req.params.jobId
    );

    res.json({ success: true, newMatch: match.match });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --------------------------------------------
// GET /api/dashboard
// Retorna todos os roadmaps que o usuário iniciou
// --------------------------------------------
router.get("/dashboard", isAuthenticated, async (req, res) => {
  try {
    const [rows] = await db.query(`
      SELECT
        j.id,
        j.title,
        j.company,
        COUNT(js.skill_id)                                        AS total_skills,
        SUM(urp.status = 'concluido')                             AS concluded,
        ROUND(SUM(urp.status = 'concluido') / COUNT(js.skill_id) * 100) AS progress_percent
      FROM jobs j
      JOIN job_skills js ON js.job_id = j.id
      LEFT JOIN user_roadmap_progress urp
        ON urp.job_id = j.id
        AND urp.skill_id = js.skill_id
        AND urp.github_id = ?
      WHERE urp.github_id = ?
      GROUP BY j.id
    `, [req.session.user.id, req.session.user.id]);

    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;