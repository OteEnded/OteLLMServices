export default (sequelize, DataTypes, schemas, choices, hooks) => {
    return sequelize.define(
        "AiMemoryFacts",
        {
            id: {
                type: DataTypes.INTEGER,
                autoIncrement: true,
                primaryKey: true,
                allowNull: false,
            },
            owner_user_id: {
                type: DataTypes.INTEGER,
                allowNull: true,
            },
            subject: {
                type: DataTypes.STRING,
                allowNull: false,
            },
            attribute: {
                type: DataTypes.STRING,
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
            source: {
                type: DataTypes.STRING,
                allowNull: true,
            },
            confidence: {
                type: DataTypes.FLOAT,
                allowNull: true,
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
            tableName: "ai_memory_facts",
            timestamps: true,
            createdAt: "created_at",
            updatedAt: "updated_at",
            schema: schemas.project,
            indexes: [
                {
                    name: "ai_memory_facts_subject_attribute_uniq",
                    unique: true,
                    fields: ["subject", "attribute"],
                },
                {
                    name: "ai_memory_facts_subject_idx",
                    fields: ["subject"],
                },
                {
                    name: "ai_memory_facts_attribute_idx",
                    fields: ["attribute"],
                },
            ],
            hooks: hooks?.aiMemoryFact || {},
        },
    );
};
