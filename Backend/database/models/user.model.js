export default (sequelize, DataTypes, schemas, choices, hooks) => {
    return sequelize.define(
        "Users",
        {
            id: {
                type: DataTypes.INTEGER,
                autoIncrement: true,
                primaryKey: true,
                allowNull: false,
            },
            name: {
                type: DataTypes.STRING,
                allowNull: false,
            },
            username: {
                type: DataTypes.STRING,
                allowNull: false,
                unique: true,
            },
            password_hash: {
                type: DataTypes.TEXT,
                allowNull: false,
            },
            email: {
                type: DataTypes.STRING,
                allowNull: true,
            },
            role: {
                type: DataTypes.ENUM(...choices.user_role),
                allowNull: false,
                defaultValue: 'member',
            },
            is_blocked: {
                type: DataTypes.BOOLEAN,
                allowNull: false,
                defaultValue: false,
            },
            created_at: {
                type: DataTypes.DATE,
                allowNull: false,
            },
            updated_at: {
                type: DataTypes.DATE,
                allowNull: false,
            },
        },
        {
            tableName: "users",
            timestamps: true,
            createdAt: "created_at",
            updatedAt: "updated_at",
            schema: schemas.project,
            indexes: [
                {
                    name: "users_username_uniq",
                    unique: true,
                    fields: ["username"],
                },
                {
                    name: "users_role_idx",
                    fields: ["role"],
                },
                {
                    name: "users_is_blocked_idx",
                    fields: ["is_blocked"],
                },
            ],
            hooks: hooks?.user || {},
        },
    );
};