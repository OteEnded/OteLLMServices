export default (sequelize, DataTypes, schemas, choices, hooks) => {
    return sequelize.define(
        "AiSessions",
        {
            session_id: {
                type: DataTypes.UUID,
                defaultValue: DataTypes.UUIDV4,
                primaryKey: true,
                allowNull: false,
            },
            owner_user_id: {
                type: DataTypes.INTEGER,
                allowNull: true,
            },
            provider_name: {
                type: DataTypes.STRING,
                allowNull: true,
            },
            model: {
                type: DataTypes.STRING,
                allowNull: true,
            },
            title: {
                type: DataTypes.STRING,
                allowNull: true,
            },
            summary: {
                type: DataTypes.TEXT,
                allowNull: true,
            },
            system_prompt: {
                type: DataTypes.JSONB,
                allowNull: false,
                defaultValue: {},
            },
            recent: {
                type: DataTypes.JSONB,
                allowNull: false,
                defaultValue: [],
            },
            tool_trace: {
                type: DataTypes.JSONB,
                allowNull: false,
                defaultValue: [],
            },
            policy: {
                type: DataTypes.JSONB,
                allowNull: false,
                defaultValue: {},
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
            tableName: "ai_sessions",
            timestamps: false,
            schema: schemas.project,
            hooks: hooks?.aiSession || {},
        },
    );
};