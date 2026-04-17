import { DataTypes } from "sequelize";
import aiMemoryModel from "./ai_memory.model.js";
import aiMemoryFactModel from "./ai_memory_fact.model.js";
import aiSessionModel from "./ai_session.model.js";
import logMessageModel from "./log_message.model.js";
import logRequestModel from "./log_request.model.js";
import templateItemModel from "./template_item.model.js";
import userModel from "./user.model.js";

export default function initModels(sequelize, schema) {
    const choices = {
        log_messages_level: ["info", "warning", "error"],
        template_item_status: ["draft", "active", "archived"],
        template_item_priority: ["low", "medium", "high"],
        user_role: ["admin", "power", "member"],
    };

    const hooks = {
        // tableXX: {
        //     beforeSave(instance) {
        //         XXX
        //     },
        // },
        
    };

    const LogMessages = logMessageModel(sequelize, DataTypes, schema, choices, hooks);
    const LogRequests = logRequestModel(sequelize, DataTypes, schema, choices, hooks);
    const AiMemories = aiMemoryModel(sequelize, DataTypes, schema, choices, hooks);
    const AiMemoryFacts = aiMemoryFactModel(sequelize, DataTypes, schema, choices, hooks);
    const AiSessions = aiSessionModel(sequelize, DataTypes, schema, choices, hooks);
    const TemplateItems = templateItemModel(sequelize, DataTypes, schema, choices, hooks);
    const Users = userModel(sequelize, DataTypes, schema, choices, hooks);

    return {
        models: {
            AiMemories,
            AiMemoryFacts,
            AiSessions,
            LogMessages,
            LogRequests,
            TemplateItems,
            Users,
        },
        choices,
    };
}
