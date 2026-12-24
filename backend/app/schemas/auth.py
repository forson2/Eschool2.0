from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

ClientKind = Literal["web", "mobile"]
# Admin accounts can't be created from the sign-up page.
SignupRole = Literal["student", "parent", "teacher"]


class RegisterIn(BaseModel):
    firstname: str = Field(min_length=1, max_length=80)
    lastname: str = Field(min_length=1, max_length=80)
    email: EmailStr
    password: str = Field(max_length=128)
    confirm_password: str | None = None
    role: SignupRole = "student"
    country: str | None = None
    remember: bool = False
    client: ClientKind = "web"

    @field_validator("firstname", "lastname")
    @classmethod
    def _strip(cls, v: str) -> str:
        v = " ".join(v.split())
        if not v:
            raise ValueError("Please fill in your name.")
        return v


class LoginIn(BaseModel):
    email: str = Field(max_length=254)
    password: str = Field(max_length=128)
    remember: bool = False
    client: ClientKind = "web"


class RefreshIn(BaseModel):
    refresh_token: str = Field(min_length=20, max_length=200)


class TokenPair(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    expires_in: int


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    firstname: str
    lastname: str
    email: str
    role: str
    country: str | None
    avatar_filename: str | None
    plan: str
    plan_expires_at: str | None
    joined_at: str | None
    timezone: str | None


class AuthOut(TokenPair):
    user: UserOut
    # where the apps should send the user next ("welcome" = new learner's first steps)
    next: Literal["welcome", "home"] = "home"


class MessageOut(BaseModel):
    message: str


class GoogleCodeIn(BaseModel):
    code: str = Field(min_length=1, max_length=2048)
    redirect_uri: str = Field(min_length=1, max_length=500)
    remember: bool = False
    client: str = "web"


class GoogleHandoffIn(BaseModel):
    code: str = Field(min_length=1, max_length=200)
