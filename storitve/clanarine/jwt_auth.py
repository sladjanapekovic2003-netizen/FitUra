
import os
import jwt

from fastapi import Request
from fastapi.responses import JSONResponse

JWT_SECRET = os.environ["JWT_SECRET"]
JAVNE_POTI = {"/health", "/docs", "/openapi.json", "/redoc"}


def napaka(koda, sporocilo):
    return JSONResponse(
        status_code=401,
        content={"napaka": koda, "sporocilo": sporocilo},
        headers={"WWW-Authenticate": "Bearer"}
    )


async def jwt_middleware(request: Request, call_next):
    if request.url.path in JAVNE_POTI:
        return await call_next(request)

    deli = request.headers.get("Authorization", "").split()

    if len(deli) != 2 or deli[0].lower() != "bearer":
        return napaka("ZETON_MANJKA", "Manjka žeton JWT.")

    try:
        uporabnik = jwt.decode(
            deli[1],
            JWT_SECRET,
            algorithms=["HS256"],
            options={"require": ["sub", "name", "iat", "exp"]}
        )

        if (
            not isinstance(uporabnik["sub"], str)
            or not uporabnik["sub"].isdigit()
            or not isinstance(uporabnik["name"], str)
            or not uporabnik["name"]
        ):
            raise jwt.InvalidTokenError()

    except jwt.ExpiredSignatureError:
        return napaka("ZETON_POTEKEL", "Žeton JWT je potekel.")

    except jwt.InvalidTokenError:
        return napaka("ZETON_NEVELJAVEN", "Žeton JWT ni veljaven.")

    request.state.uporabnik = uporabnik
    return await call_next(request)
