export default (sequelize, DataTypes, schemas, choices, hooks) => {
    return sequelize.define(
        "AiMemories",
        {
            owner_user_id: {
                type: DataTypes.INTEGER,
                allowNull: true,
            },
            memory_key: {
                type: DataTypes.STRING,
                primaryKey: true,
                allowNull: false,
            },
            value_json: {
                type: DataTypes.JSONB,
                allowNull: false,
                defaultValue: null,
            },
            value_text: {
                type: DataTypes.TEXT,
                allowNull: false,
                defaultValue: "",
            },
            created_at: {
                type: DataTypes.DATE,
                allowNull: false,
            },
            updated_at: {
                type: DataTypes.DATE,
                allowNull: false,
            },
            last_accessed_at: {
                type: DataTypes.DATE,
                allowNull: true,
            },
        },
        {
            tableName: "ai_memories",
            timestamps: true,
            createdAt: "created_at",
            updatedAt: "updated_at",
            schema: schemas.project,
            hooks: hooks?.aiMemory || {},
        },
    );
};