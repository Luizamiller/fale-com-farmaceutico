/** Como o backend deste projeto sobe dentro do navegador na demonstração online. */
export const CONFIG_DEMO = {
  nome: "Bem Viver · Fale com o farmacêutico",
  repo: "https://github.com/Luizamiller/fale-com-farmaceutico",
  servidor: {
    pacotes: ["fastapi", "pydantic", "sqlalchemy", "argon2-cffi", "cryptography", "httpx"],
    micropip: ["pydantic-settings", "pyjwt"],
    env: {"DATABASE_URL": "sqlite:////tmp/farmaceutico.db"} as Record<string, string>,
    inicio: "from app.db import Base, engine, SessionLocal\nfrom app.seed import semear\nBase.metadata.create_all(engine)\nwith SessionLocal() as db:\n    semear(db)\nfrom app.main import app",
  },
};
