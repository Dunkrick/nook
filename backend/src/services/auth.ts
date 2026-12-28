import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import prisma from "../prisma.js";
import { Prisma } from "../generated/prisma/client.js";
import { ValidationError } from "../lib/error.js";
import type { RegisterUserInput, AuthResponse, LoginUserInput } from "../types/auth.js";
import type { User } from "../generated/prisma/client.js";
import { env } from "../config/env.js";

export function createAuthResponse(user: User): AuthResponse {
    //get jwt secret
    const secret = env.JWT_SECRET;

    //check if jwt secret is configured
    if (!secret) {
        throw new Error("JWT_SECRET is not configured");
    }
    //Generate JWT 
    const token = jwt.sign(
        { userId: user.id, email: user.email, name: user.name },
        secret,
        {
            expiresIn: "7d",
        }
    );
    // return the authResponse
    return { token, user: { id: user.id, name: user.name, email: user.email } };
}

export async function registerUser(
    userData: RegisterUserInput
): Promise<AuthResponse> {
    const email = userData.email.trim().toLowerCase();

    // 1. Check if user already exists
    const existingUser = await prisma.user.findUnique({
        where: {
            email,
        },
    });

    if (existingUser) {
        throw new ValidationError("Email is already registered", 409); // 409 Conflict
    }

    // 2. Hash the password securely
    const SALT_ROUNDS = 10;
    const passwordHash = await bcrypt.hash(userData.password, SALT_ROUNDS);

    // 3. Create the new user in the database
    let user: User;
    try {
        user = await prisma.user.create({
            data: {
                name: userData.name.trim(),
                email,
                passwordHash,
            },
        });
    } catch (error) {
        if (
            error instanceof Prisma.PrismaClientKnownRequestError &&
            error.code === "P2002"
        ) {
            throw new ValidationError("Email is already registered", 409);
        }
        throw error;
    }

    return createAuthResponse(user);
}

export async function loginUser(userData: LoginUserInput): Promise<AuthResponse> {
    const email = userData.email.trim().toLowerCase();
    const user = await prisma.user.findUnique({
        where: {
            email,
        },
    });

    if (!user || !user.passwordHash) {
        throw new ValidationError("Invalid email or password", 401);
    }

    const isPasswordValid = await bcrypt.compare(
        userData.password,
        user.passwordHash
    );

    if (!isPasswordValid) {
        throw new ValidationError("Invalid email or password", 401);
    }

    return createAuthResponse(user);
}